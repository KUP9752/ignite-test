// Fetches one real day from oeffentlichevergabe.de through the adapter and prints what came back.
// Network only, no database.
//   bun scripts/oeffentlichevergabe-smoke.ts [YYYY-MM-DD]   (default: yesterday, Berlin time)
import { countBy, entries, sortBy } from 'remeda';
import { oeffentlichevergabeAdapter, type OeffentlichevergabeNotice } from '../src/oeffentlichevergabe';

const arg = process.argv[2];
const day = arg
    ? Temporal.PlainDate.from(arg)
    : Temporal.Now.plainDateISO('Europe/Berlin').subtract({ days: 1 });

const started = performance.now();
const rows = await oeffentlichevergabeAdapter.fetchDay(day);
const seconds = ((performance.now() - started) / 1000).toFixed(1);
const notices = rows.map(row => row.payload as OeffentlichevergabeNotice);

const directive = /^3\d{4}[LR]\d{4}$/;
const kind = (notice: OeffentlichevergabeNotice) =>
    notice['legal-basis'] === undefined ? 'none given' : directive.test(notice['legal-basis']) ? 'EU directive' : 'national';

const table = (title: string, counts: Record<string, number>) => {
    console.log(`\n${title}`);
    for (const [key, count] of sortBy(entries(counts), [([, count]) => count, 'desc'])) {
        console.log(`  ${String(count).padStart(6)}  ${key}`);
    }
};

const count = (has: (notice: OeffentlichevergabeNotice) => boolean) => notices.filter(has).length;

console.log(`oeffentlichevergabe ${day}: ${rows.length} notice versions in ${seconds}s`);
console.log(`  unique external ids:      ${new Set(rows.map(row => row.externalId)).size}`);
console.log(`  with procedure-identifier: ${count(notice => notice['procedure-identifier'] !== undefined)}`);
console.log(`  with document-url-lot:     ${count(notice => notice['document-url-lot'].length > 0)}`);
console.log(`  with a tender deadline:    ${count(notice => notice['deadline-receipt-tender-date-lot'].length > 0)}`);
console.log(`  payload JSON size:         ${(JSON.stringify(notices).length / 1e6).toFixed(1)} MB`);

table('by legal basis', countBy(notices, notice => notice['legal-basis'] ?? '(none)'));
table('EU or national', countBy(notices, kind));
table('by form type', countBy(notices, notice => notice['form-type'] ?? '(none)'));
table('by format', countBy(notices, notice => notice['customization-id'] ?? '(none)'));
