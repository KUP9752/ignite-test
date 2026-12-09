import {
    and,
    db,
    eq,
    evaluation,
    evaluationEvidence,
    searchSet,
    sql,
    tenderNotice,
    type EvaluationOutcome,
    type JudgeAnswer,
} from '@ignite/db';
import { tenderPassages, type DocumentText, type Passage, type SearchSetDefinition } from '@ignite/search-sets';
import { groupBy, isEmpty, uniqueBy } from 'remeda';
import { sendJob, type JobHandler } from '../boss';
import { sendAlerts, type NewMatch } from './alerts';
import { JudgeBusy, JudgeUnavailable, configuredJudge, type JudgeClient } from './judge';
import { evaluate, evidenceOf, type Result } from './result';

// tenders evaluated at once; each may wait on the judge once per set
const concurrency = 8;

// a job stops starting tenders after this and queues the next one
const jobBudgetMs = 4 * 60_000;

type StoredSet = { key: string; definition: SearchSetDefinition; definitionHash: string };


type Pending = { tenderId: string; searchSetKey: string; inputsHash: string };

/**
 * Every tender and set whose evaluation is missing or out of date: the tender's notices or document
 * texts changed (its inputsHash), or the set's definition did. With a judge, also those not judged
 * for want of one. Newest tenders first, so the latest notices are categorised first.
 */
const pendingEvaluations = async (withJudge: boolean) => (await db.execute(sql`
    with inputs as (
        select t."id" "tenderId",
            md5(
                coalesce((select string_agg(tn."rawNoticeId"::text || ':' || md5(tn."notice"::text), ',' order by tn."rawNoticeId")
                          from "tenderNotice" tn where tn."tenderId" = t."id"), '')
                || '|' ||
                coalesce((select string_agg(distinct b."textSha256", ',' order by b."textSha256")
                          from "tenderNotice" tn
                          join "noticeDocumentLink" l on l."rawNoticeId" = tn."rawNoticeId"
                          join "documentFile" f on f."documentLinkId" = l."documentLinkId" and f."removedAt" is null
                          join "documentBlob" b on b."sha256" = f."currentSha256" and b."extractStatus" = 'done'
                          where tn."tenderId" = t."id"), '')
            ) "inputsHash",
            (select max(r."publishedOn") from "tenderNotice" tn join "rawNotice" r on r."id" = tn."rawNoticeId"
             where tn."tenderId" = t."id") "latest"
        from "tender" t
    )
    select i."tenderId", s."key" "searchSetKey", i."inputsHash"
    from inputs i
    cross join "searchSet" s
    left join "evaluation" e on e."tenderId" = i."tenderId" and e."searchSetKey" = s."key"
    where e."id" is null
        or e."inputsHash" <> i."inputsHash"
        or e."definitionHash" <> md5(s."definition"::text)
        or (${withJudge} and e."outcome" = 'not-judged')
    order by i."latest" desc nulls last, i."tenderId", s."key"
`)) as unknown as Pending[];

/** A tender's notices and the current text of each document its pages hold, a text two files share read once. */
const tenderInputs = async (tenderId: string) => {
    const notices = await db
        .select({ rawNoticeId: tenderNotice.rawNoticeId, notice: tenderNotice.notice })
        .from(tenderNotice)
        .where(eq(tenderNotice.tenderId, tenderId))
        .orderBy(tenderNotice.rawNoticeId);

    const documents = (await db.execute(sql`
        select distinct on (f."id") v."id" "documentVersionId", f."path", b."text", b."textSha256"
        from "tenderNotice" tn
        join "noticeDocumentLink" l on l."rawNoticeId" = tn."rawNoticeId"
        join "documentFile" f on f."documentLinkId" = l."documentLinkId" and f."removedAt" is null
        join "documentBlob" b on b."sha256" = f."currentSha256" and b."extractStatus" = 'done'
        join "documentVersion" v on v."documentFileId" = f."id" and v."sha256" = f."currentSha256"
        where tn."tenderId" = ${tenderId}
        order by f."id", v."seenAt" desc
    `)) as unknown as (DocumentText & { textSha256: string })[];

    return {
        notices,
        documents: uniqueBy([...documents].sort((a, b) => a.path.localeCompare(b.path)), document => document.textSha256),
    };
};

/** Replaces the tender's evaluation for the set and its evidence; nothing when the tender was merged away meanwhile. */
const store = (pending: Pending, set: StoredSet, passages: Passage[], result: Result) =>
    db.transaction(async tx => {
        // holds the tender until the end, so a merge can't delete it under the insert
        const [held] = await tx.execute(sql`select 1 from "tender" where "id" = ${pending.tenderId} for key share`);
        if (!held) return { newMatch: false };
        const [previous] = await tx
            .select({ outcome: evaluation.outcome })
            .from(evaluation)
            .where(and(eq(evaluation.tenderId, pending.tenderId), eq(evaluation.searchSetKey, pending.searchSetKey)));

        const answers = result.verdict?.ok
            ? Object.fromEntries(result.verdict.answers.map(({ questionId, answer, reason }): [string, JudgeAnswer] => [questionId, { answer, reason }]))
            : null;
        const values = {
            definitionHash: set.definitionHash,
            inputsHash: pending.inputsHash,
            outcome: result.outcome,
            score: result.signals.score,
            answers,
            model: result.model ?? null,
            judgeError: result.verdict && !result.verdict.ok ? result.verdict.error : null,
            passagesRead: result.read?.length ?? null,
            passagesTotal: passages.length,
            evaluatedAt: new Date(),
        };

        const [stored] = await tx
            .insert(evaluation)
            .values({ tenderId: pending.tenderId, searchSetKey: pending.searchSetKey, ...values })
            .onConflictDoUpdate({ target: [evaluation.tenderId, evaluation.searchSetKey], set: values })
            .returning({ id: evaluation.id });
        const id = stored!.id;

        await tx.delete(evaluationEvidence).where(eq(evaluationEvidence.evaluationId, id));
        const evidence = evidenceOf(result, passages);
        if (!isEmpty(evidence)) {
            await tx.insert(evaluationEvidence).values(evidence.map((entry, position) => ({ ...entry, evaluationId: id, position })));
        }
        return { newMatch: result.outcome === 'match' && previous?.outcome !== 'match' };
    });

type Totals = Record<EvaluationOutcome, number>;

/** Evaluates one tender against the sets it is pending for. Returns false when the judge is busy and the run should stop. */
type Run = { judge: JudgeClient | null; totals: Totals; newMatches: NewMatch[] };

const evaluateTender = async (tenderId: string, pending: Pending[], sets: Map<string, StoredSet>, run: Run) => {
    const { notices, documents } = await tenderInputs(tenderId);
    const passages = tenderPassages(notices.map(({ rawNoticeId, notice }) => ({ rawNoticeId, ...notice })), documents);
    const cpv = notices.flatMap(({ rawNoticeId, notice }) => notice.cpv.map(code => ({ rawNoticeId, code })));

    for (const entry of pending) {
        const set = sets.get(entry.searchSetKey);
        if (!set) continue;

        let result: Result;
        try {
            result = await evaluate(set.definition, passages, cpv, run.judge);
        } catch (error) {
            if (error instanceof JudgeUnavailable) {
                console.warn(`[evaluations.run] no judge: ${error.message}; tenders above a set's minimum are kept as not judged`);
                run.judge = null;
                result = await evaluate(set.definition, passages, cpv, null);
            } else if (error instanceof JudgeBusy) {
                console.warn(`[evaluations.run] judge busy: ${error.message}`);
                return false;
            } else throw error;
        }

        const { newMatch } = await store(entry, set, passages, result);
        run.totals[result.outcome] += 1;
        if (newMatch) run.newMatches.push({ tenderId, searchSetKey: entry.searchSetKey });
    }
    return true;
};

/**
 * Evaluates every tender against every search set whose evaluation is missing or out of date.
 * One job runs at a time; it works for jobBudgetMs, then queues the next.
 */
export const runEvaluations: JobHandler<'evaluations.run'> = async () => {
    const started = Date.now();
    const run: Run = {
        judge: configuredJudge(),
        totals: { match: 0, 'no-match': 0, 'below-threshold': 0, 'not-judged': 0, 'judge-failed': 0 },
        newMatches: [],
    };

    const sets = new Map((await db
        .select({ key: searchSet.key, definition: searchSet.definition, definitionHash: sql<string>`md5(${searchSet.definition}::text)` })
        .from(searchSet)).map(set => [set.key, set]));

    const report = async (end: string) => {
        console.info(`[evaluations.run] ${Object.entries(run.totals).map(([outcome, count]) => `${count} ${outcome}`).join(', ')}; ${end}`);
        await sendAlerts(run.newMatches, new Map([...sets.values()].map(set => [set.key, set.definition.name])));
    };

    const pending = await pendingEvaluations(run.judge !== null);
    const byTender = Object.entries(groupBy(pending, entry => entry.tenderId));

    for (let next = 0; next < byTender.length; next += concurrency) {
        if (Date.now() - started > jobBudgetMs) {
            await report('more to come');
            await sendJob('evaluations.run', {}, { singletonKey: 'evaluations' });
            return;
        }
        const results = await Promise.all(byTender.slice(next, next + concurrency).map(([tenderId, entries]) =>
            evaluateTender(tenderId, entries, sets, run)));
        if (results.includes(false)) {
            await report('judge busy, trying again in 5 minutes');
            await sendJob('evaluations.run', {}, { singletonKey: 'evaluations', startAfter: 300 });
            return;
        }
    }

    await report(`${byTender.length} tenders, none left`);
};

