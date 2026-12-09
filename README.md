# Running
Needs a `.env` in the repo root.

```sh
bun install
bun run infra:up    # postgres, tika
bun run db:migrate
bun run --filter @ignite/worker dev
bun run --filter @ignite/api dev
bun run --filter @ignite/web dev
```

`bun run dev` starts all three, `bun run stack` runs everything in docker.

The worker backfills TED from 2023-10-25 on its first run. To load only recent days, set a fake cursor first:

```sql
insert into "sourceCursor" (source, "lastLoadedOn") values ('ted', '2026-11-30');
```

The worker stores tender documents in `DOCUMENTS_DIR` (default `data/documents`) and checks at most `DOCUMENT_PAGE_LIMIT` pages (default 50), rechecking those daily until their tender deadline. It reads their text through Tika at `TIKA_URL` (default `http://localhost:9998`, started by `infra:up`).

Jobs, their retries and errors are in `pgboss.job`; jobs out of retries move to the `*.failed` queues:

```sql
select name, state, retry_count, start_after, output from pgboss.job where name like 'documents%' order by created_on desc;
select status, count(*) from "documentLink" group by 1;
select "extractStatus", "extractError", count(*) from "documentBlob" group by 1, 2;
```

After each fetched day, `tenders.assign` reads new and changed notices into one shape (`tenderNotice.notice`) and puts each into its `tender`. Notices sharing a procedure identifier, a notice identifier or a tender's page on a known platform are one tender, whichever source they came from. Raise `normalizeVersion` in `apps/worker/src/tenders/assign.ts` to read every notice again.

```sql
select t.id, count(*) notices, array_agg(distinct r.source) sources, min(n.notice->>'title') title
from tender t join "tenderNotice" n on n."tenderId" = t.id join "rawNotice" r on r.id = n."rawNoticeId"
group by t.id order by notices desc limit 20;
```

Then `companies.assign` matches each notice's buyers and winners (`organisationMention`) to an `organisation`. Mentions sharing an identifier (VAT number, register number with its court, Leitweg-ID, a buyer's own UUID) or a name at one postcode are one organisation; `packages/companies` holds the rules. An organisation's `kind` (authority, public-undertaking, private, unknown) comes from buyers' legal types, else from a company form in the name.

```sql
select o.name, o.kind, m.role, count(*) notices
from organisation o join "organisationMention" m on m."organisationId" = o.id
group by 1, 2, 3 order by notices desc limit 20;
```

Tenders and organisations are joined up as notices arrive, never split. After changing the rules, rebuild them:

```sql
truncate "organisationMention", "organisationKey", organisation;
update "tenderNotice" set "partiesVersion" = null;
-- and for tenders: truncate "tenderNotice", "tenderKey", tender, "organisationMention", "organisationKey", organisation;
```

Then `evaluations.run` evaluates every tender against every search set (`evaluation`, with its `evaluationEvidence`). The set's signals score the tender's notices and the text of its documents; a tender that reaches the set's `minScore` goes to the judge, Claude (`judge.model`, Haiku by default), which answers the set's questions over the passages that say most and cites the ones it relied on. The match rule turns the answers into `match` or `no-match`. A tender is evaluated again when its notices, its documents' text or the set's definition change. The judge needs `ANTHROPIC_API_KEY` in `.env`; without it, or with `EVALUATION_JUDGE=off`, tenders above the minimum are kept as `not-judged` and judged once a key is there.

```sql
select "searchSetKey", outcome, count(*) from evaluation group by 1, 2 order by 1, 2;
select e.outcome, x.kind, x.label, x.passage, x."documentPath"
from evaluation e join "evaluationEvidence" x on x."evaluationId" = e.id
where e."searchSetKey" = 'forschungszulage' and e.outcome = 'match' order by e.id, x.position;
```

Search sets live in the `searchSet` table and are edited on the web app's start page. On start, the API adds each file in `packages/search-sets/definitions/` whose key is not stored yet; a stored set is never overwritten by its file. The web dev server sends `/api` to `API_URL` (default `http://localhost:5000`).

To download the files of pending document pages to `downloads/`:

```sh
cd apps/worker
bun run documents:download --limit 20    # --platform satellite, --out <dir>
```

# Improvements
- OCR. Tika doesn't read scans itself: it hands images and image-only PDF pages to an engine, by default
Tesseract, which `apache/tika:latest-full` includes. `tika-config.json` sets it to German and English. Tika 4.2 can
also hand them to a vision model (`claude-vlm-parser`, `gemini-vlm-parser`, `openai-vlm-parser`), which may read
scanned forms, tables and drawings better.

# Requirements
A tool that keeps a register of German tender notices up to date, categories every notice
against search sets, and shows which private companies are behind the matches.

## Sources and Register
- Load German notices from TED into your own register. Start with a backfill of past
notices, then keep loading new notices as they are published, without manual steps.

- Add further tender platforms as sources. Find out which platforms matter and tell us
how you found them. The same tender appearing on several sources is one record in
the register.

- Fetch the original tender documents wherever a notice links to them and use their
content in the evaluation — not only the notice text.

## Search sets
- A search set is a named set of criteria that defines what to look for. Search sets are
configuration, not code: a user must be able to add or change a search set without
changing the program.

- Build two search sets:
    1. Forschungszulage: signs of R&D and innovation work in the tender.
    2. A second search set that a user defines.

- The Forschungszulage is only one of the schemes and topics we look for. The tool
must handle any number of search sets.

## Categorisation and companies
- Categorize every notice against every search set. For each result, show the evidence:
the passage and the document that led to it.

- Link notices to the private companies involved, in both roles: companies that issue
tenders and companies that win them. The same company across notices and sources
is one record.

- When someone enters a company name, show its notices, its role in each, the search
set results, and how its matching activity develops over time.
Display the results clearly — a basic UI, a table, or formatted terminal output. The format
matters less than the clarity.
Define your own test cases. Tell us why you chose them and what they show.

## IF YOU WANT TO GO FURTHER
1. Evaluate how to identify further sources for tenders issued by private companies
1. Rank companies per search set and flag those with growing matching activity as hot
prospects
1. Let the user filter by region, sector, contract value or date, across many companies
at once
1. Send an alert when a new notice matches a search set
1. Add CSV export so the sales team can pull data into a spreadsheet
1. Measure how good the categorization is — for example on a sample you label by
hand
These stretch goals are suggestions. Add your own if you see something useful, we didn't list.

