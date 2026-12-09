/**
 * Compares a search set's stored results with a sample labelled by hand, in
 * packages/search-sets/labels/<set>.csv: one notice per line, by source and its id there,
 * and whether the set should match its tender.
 *
 *   bun run evaluations:measure forschungszulage
 *
 * Signal recall: how many of the labelled matches the signals send to the judge.
 * Precision and recall: of the judged ones, how the judge's matches agree with the labels.
 */
import { db, sql } from '@ignite/db';

const set = process.argv[2] ?? 'forschungszulage';
const file = Bun.file(`${import.meta.dir}/../../../packages/search-sets/labels/${set}.csv`);
if (!(await file.exists())) throw new Error(`No labels for ${set}: write packages/search-sets/labels/${set}.csv`);

// the labels' CSV: a header, then source,notice,expected,why; why may be quoted
const labels = (await file.text())
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map(line => {
        const [source, notice, expected, ...why] = line.split(',');
        return { source: source!, notice: notice!, expected: expected === 'yes', why: why.join(',').replace(/^"|"$/g, '').replace(/""/g, '"') };
    });

const results = (await db.execute(sql`
    select r."source", r."externalId", e."outcome", e."score", e."answers"
    from "rawNotice" r
    join "tenderNotice" tn on tn."rawNoticeId" = r."id"
    left join "evaluation" e on e."tenderId" = tn."tenderId" and e."searchSetKey" = ${set}
    where (r."source", r."externalId") in (${sql.join(labels.map(label => sql`(${label.source}, ${label.notice})`), sql`, `)})
`)) as unknown as { source: string; externalId: string; outcome: string | null; score: number | null }[];
const bySource = new Map(results.map(result => [`${result.source}:${result.externalId}`, result]));

const rows = labels.map(label => ({ ...label, result: bySource.get(`${label.source}:${label.notice}`) }));
const missing = rows.filter(row => !row.result?.outcome);
const found = rows.filter(row => row.result?.outcome);

const positives = found.filter(row => row.expected);
const sentToJudge = positives.filter(row => row.result!.outcome !== 'below-threshold');
const judged = found.filter(row => row.result!.outcome === 'match' || row.result!.outcome === 'no-match');
const count = (expected: boolean, matched: boolean) => judged.filter(row => row.expected === expected && (row.result!.outcome === 'match') === matched).length;
const [tp, fp, fn, tn] = [count(true, true), count(false, true), count(true, false), count(false, false)];
const missedBySignals = positives.length - sentToJudge.length;
const percent = (part: number, whole: number) => (whole === 0 ? 'n/a' : `${Math.round((100 * part) / whole)}%`);

console.info(`${set}: ${labels.length} labelled notices, ${found.length} evaluated${missing.length ? `, ${missing.length} not in this register` : ''}`);
console.info(`signal recall: ${sentToJudge.length} of ${positives.length} labelled matches reach the judge (${percent(sentToJudge.length, positives.length)})`);
console.info(`judged: ${judged.length}; ${tp} right matches, ${fp} wrong matches, ${fn} missed, ${tn} right rejections`);
const waiting = sentToJudge.length - (tp + fn);
console.info(`judge precision ${percent(tp, tp + fp)}, judge recall ${percent(tp, tp + fn)}; end-to-end recall ${waiting > 0 ? 'n/a' : percent(tp, tp + fn + missedBySignals)}`);
if (found.some(row => row.result!.outcome === 'not-judged')) console.info('some tenders are not judged yet: set ANTHROPIC_API_KEY and let evaluations.run finish');

const disagreements = found.filter(row => {
    const outcome = row.result!.outcome;
    if (outcome === 'match') return !row.expected;
    if (outcome === 'no-match' || outcome === 'below-threshold') return row.expected;
    return false;
});
for (const row of disagreements) {
    console.info(`  ${row.expected ? 'missed' : 'wrong'}: ${row.source} ${row.notice} (${row.result!.outcome}, score ${row.result!.score}): ${row.why}`);
}

await db.$client.close();
