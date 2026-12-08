// Which e-procurement platforms hold the tender documents of German notices, and how much each matters.
//
// Every notice in the oeffentlichevergabe.de export links to its procurement documents (eForms BT-15).
// The link's host names the platform, and the link's shape names the software behind it: many platforms
// run the same product, so a document fetcher written once per product covers all of them.
// The product names are read off the URL shapes, not taken from a vendor list.
//
//   bun scripts/platform-census.ts --month 2026-11          download a month's export (about 100 MB) and count it
//   bun scripts/platform-census.ts path/to/export.zip       count a downloaded export ZIP (pubDay or pubMonth)
//   bun scripts/platform-census.ts path/to/unzipped/dir     count a directory of the export's XML files
import { Unzip, UnzipInflate } from 'fflate';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { entries, sortBy } from 'remeda';
import { fetchExport, parseNotice, type OeffentlichevergabeNotice } from '../src/oeffentlichevergabe';

type Family = { name: string; matches: (url: URL) => boolean };

const hostIs = (url: URL, ...domains: string[]) =>
    domains.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`));

// first match wins: shapes before hosts, as a shared product runs on many hosts
const families: Family[] = [
    { name: 'cosinex Vergabemarktplatz (…/Satellite/notice/CX…)', matches: url => /\/notice\/CX[A-Z0-9]+/.test(url.pathname) },
    {
        name: 'Administration Intelligence (…/NetServer/…, TenderOID=54321-…)',
        // only the query form: 54321-Tender- ids also turn up in the paths of other hosts (evergabe.de,
        // vergabe24.de), which would split one host over two products
        matches: url => url.pathname.includes('/NetServer/') || /(TenderOID|TWOID)=54321-Tender/.test(url.search),
    },
    { name: 'evergabe.bieter deep link (…/evergabe.bieter/api/supplier/…)', matches: url => url.pathname.includes('/evergabe.bieter/') },
    { name: 'e-Vergabe des Bundes (evergabe-online.de)', matches: url => hostIs(url, 'evergabe-online.de') },
    { name: 'Subreport ELViS', matches: url => hostIs(url, 'subreport.de', 'subreport-elvis.de') },
    { name: 'RIB (meinauftrag.rib.de)', matches: url => hostIs(url, 'rib.de') },
    { name: 'Deutsche eVergabe (deutsche-evergabe.de)', matches: url => hostIs(url, 'deutsche-evergabe.de') },
    { name: 'evergabe.de', matches: url => hostIs(url, 'evergabe.de') },
];
const otherFamily = 'other hosts (long tail)';

const parseUrl = (text: string) => {
    try {
        return new URL(text);
    } catch {
        return undefined;
    }
};

const directive = /^3\d{4}[LR]\d{4}$/;
type Basis = 'eu' | 'national' | 'none';
const basisOf = (notice: OeffentlichevergabeNotice): Basis =>
    notice['legal-basis'] === undefined ? 'none' : directive.test(notice['legal-basis']) ? 'eu' : 'national';

type Tally = { notices: number; eu: number; national: number; none: number; hosts: Map<string, number> };
const emptyTally = (): Tally => ({ notices: 0, eu: 0, national: 0, none: 0, hosts: new Map() });

const byFamily = new Map<string, Tally>();
const byHost = new Map<string, Tally>();
const overall = emptyTally();
let withDocuments = 0;
let unreadable = 0;

const add = (tally: Tally, basis: Basis, host?: string) => {
    tally.notices++;
    tally[basis]++;
    if (host) tally.hosts.set(host, (tally.hosts.get(host) ?? 0) + 1);
};

const decoder = new TextDecoder();

const countNotice = (name: string, bytes: Uint8Array) => {
    let notice: OeffentlichevergabeNotice;
    try {
        notice = parseNotice(decoder.decode(bytes));
    } catch (error) {
        unreadable++;
        console.warn(`skipped ${name}: ${error}`);
        return;
    }

    const basis = basisOf(notice);
    add(overall, basis);

    const urls = notice['document-url-lot'].map(parseUrl).filter(url => url !== undefined);
    // a notice counts once per family and once per host, by its first link for the family
    const [first] = urls;
    if (first === undefined) return;
    withDocuments++;

    const host = (url: URL) => url.hostname.replace(/^www\./, '').toLowerCase();
    const family = families.find(candidate => candidate.matches(first))?.name ?? otherFamily;
    byFamily.set(family, byFamily.get(family) ?? emptyTally());
    add(byFamily.get(family)!, basis, host(first));

    for (const hostName of new Set(urls.map(host))) {
        byHost.set(hostName, byHost.get(hostName) ?? emptyTally());
        add(byHost.get(hostName)!, basis);
    }
};

// streams a ZIP entry by entry, so a month (about 550 MB of XML) never sits in memory at once
const countZip = async (stream: ReadableStream<Uint8Array>) => {
    const unzip = new Unzip(file => {
        if (!file.name.endsWith('.xml')) return;
        const chunks: Uint8Array[] = [];
        file.ondata = (error, data, final) => {
            if (error) throw error;
            chunks.push(data);
            if (final) countNotice(file.name, Buffer.concat(chunks));
        };
        file.start();
    });
    unzip.register(UnzipInflate);

    for await (const chunk of stream) unzip.push(chunk);
    unzip.push(new Uint8Array(0), true);
};

const countDirectory = async (directory: string) => {
    for (const name of readdirSync(directory).filter(file => file.endsWith('.xml'))) {
        countNotice(name, await Bun.file(join(directory, name)).bytes());
    }
};

const [first, second] = process.argv.slice(2);
let label: string;

if (first === '--month' && second) {
    const month = Temporal.PlainYearMonth.from(second);
    label = `month ${month}`;
    console.info(`downloading the ${month} export…`);
    const response = await fetchExport({ pubMonth: month }, 'eforms.zip');
    await countZip(response.body!);
} else if (first && statSync(first).isDirectory()) {
    label = first;
    await countDirectory(first);
} else if (first) {
    label = first;
    await countZip(Bun.file(first).stream());
} else {
    console.error('usage: bun scripts/platform-census.ts --month YYYY-MM | export.zip | unzipped-directory');
    process.exit(1);
}

const percent = (part: number, whole: number) => `${((100 * part) / whole).toFixed(1)}%`.padStart(6);
const column = (value: number) => String(value).padStart(7);

console.log(`\noeffentlichevergabe.de export, ${label}`);
console.log(`  notices:              ${overall.notices} (EU ${overall.eu}, national ${overall.national}, no legal basis ${overall.none})`);
console.log(`  with a document link: ${withDocuments} (${percent(withDocuments, overall.notices).trim()})`);
console.log(`  distinct hosts:       ${byHost.size}`);
if (unreadable > 0) console.log(`  unreadable notices:   ${unreadable}`);

console.log('\nplatform software, by the notice\'s first document link (share of notices with a link)');
console.log(`${'notices'.padStart(7)}  ${'share'.padStart(6)} ${'cumul.'.padStart(6)}  ${'EU'.padStart(7)}${'nat.'.padStart(7)}${'none'.padStart(7)}  software  [top hosts]`);
let cumulative = 0;
const familyRows = sortBy(entries(Object.fromEntries(byFamily)), [([name]) => name === otherFamily, 'asc'], [([, tally]) => tally.notices, 'desc']);
for (const [name, tally] of familyRows) {
    cumulative += tally.notices;
    const topHosts = sortBy([...tally.hosts], [([, count]) => count, 'desc']).slice(0, 5).map(([host]) => host);
    console.log(
        `${column(tally.notices)}  ${percent(tally.notices, withDocuments)} ${percent(cumulative, withDocuments)}  `
        + `${column(tally.eu)}${column(tally.national)}${column(tally.none)}  ${name}  [${topHosts.join(', ')}${tally.hosts.size > 5 ? `, +${tally.hosts.size - 5}` : ''}]`,
    );
}

console.log('\ntop hosts (a notice counts once per host it links to)');
console.log(`${'notices'.padStart(7)}  ${'share'.padStart(6)}  ${'EU'.padStart(7)}${'nat.'.padStart(7)}${'none'.padStart(7)}  host`);
for (const [host, tally] of sortBy([...byHost], [([, tally]) => tally.notices, 'desc']).slice(0, 40)) {
    console.log(`${column(tally.notices)}  ${percent(tally.notices, withDocuments)}  ${column(tally.eu)}${column(tally.national)}${column(tally.none)}  ${host}`);
}
