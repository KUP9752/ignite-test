# Ignite

Ignite keeps a register of German public tender notices up to date and evaluates every tender against search sets, such as the Forschungszulage. It also shows which private companies are behind the matches, as buyers or as winners.

- **Register.** Notices come from TED and from the Bekanntmachungsservice (oeffentlichevergabe.de). The register is backfilled, then loaded hourly. A tender published on both sources is one record.
- **Documents.** Tender documents are fetched from the platform page a notice links to, and their text is read through Tika.
- **Search sets.** Each set is a JSON definition, edited in the app. Signals (weighted terms and CPV codes) pick the candidates; Claude answers the set's questions about those candidates; a rule turns the answers into match or no match. Every result keeps its evidence: the passage, and the notice field or document file it came from.
- **Companies.** Buyers and winners are matched to organisations across notices and sources. Searching for a company shows its notices, its role in each, every set's result, and its activity month by month.
- **Extras.** Prospects (companies ranked per set, with the growing ones flagged), filters, CSV export, alerts on new matches, and a measurement against a sample labelled by hand.

## Running

Needs Bun, Docker and a `.env` in the repo root (`DATABASE_URL`, `POSTGRES_PASS`, and `ANTHROPIC_API_KEY` for the judge).

```sh
bun install
bun run infra:up    # postgres, tika
bun run db:migrate
bun run dev         # worker, api (port 5000) and web (http://localhost:5173)
```

`bun run stack` runs the database, Tika, the migrations, the API and the worker in Docker; the web app still runs with `bun run --filter @ignite/web dev`. `bun test` runs all tests and `bun run typecheck` checks every package.

| Variable | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | The judge's credentials. Without them, tenders that reach a set's minimum wait as *not judged*, and are judged once a key is set. |
| `EVALUATION_JUDGE` | on | `off` skips the judge even with a key. |
| `ALERT_WEBHOOK_URL` | none | Slack, Mattermost or Teams incoming webhook for new matches. |
| `APP_URL` | `http://localhost:5173` | Base of the links in alerts. |
| `DOCUMENTS_DIR` | `data/documents` | Where downloaded tender documents are stored, by sha256. |
| `DOCUMENT_PAGE_LIMIT` | 50 | Platform pages checked per planning run. |
| `TIKA_URL` | `http://localhost:9998` | Text extraction. |

The worker backfills TED from 2023-10-25 and the Bekanntmachungsservice from 2022-12-13 on its first run. To load only recent days, set the cursors first:

```sql
insert into "sourceCursor" (source, "lastLoadedOn") values ('ted', '2026-11-30'), ('oeffentlichevergabe', '2026-11-30');
```

## The app

- **Results**: a search set's matches, or every candidate. Filter by title, date, region (NUTS prefix), CPV prefix or minimum value, and export as CSV. Each row shows the judge's reason, or the terms that hit.
- **Tender**: for each set, the outcome, the signal score against the set's minimum, each question with the judge's answer, reason and quoted sentence, and every signal with its passage and source. Below that, the tender's notices from every source, with buyers and winners linking to their company page, and its documents.
- **Companies**: search by name, private companies only by default. A company page shows its identifiers, spellings and places; two charts per month (notices as buyer and as winner, and tenders matched per set); and every notice it appears in, with its role and each set's result.
- **Prospects**: private companies ranked by the matched tenders they took part in. *Hot* means at least two matches in the latest window and more than in the window before.
- **Search sets**: create and edit definitions. Saving checks a definition and lists every problem at once.

## How it works

```mermaid
flowchart LR
    TED[TED Search API] --> plan[notices.plan<br/>hourly per source]
    DOE[oeffentlichevergabe.de<br/>daily export] --> plan
    plan --> fetch[notices.fetch-day]
    fetch --> raw[(rawNotice)]
    fetch --> links[(documentLink)]
    links --> dplan[documents.plan<br/>every 15 min] --> check[documents.check] --> files[(documentFile, Version, Blob)]
    files --> extract[documents.extract<br/>Tika]
    fetch --> assign[tenders.assign] --> tenders[(tender, tenderNotice)]
    assign --> companies[companies.assign] --> orgs[(organisation, organisationMention)]
    assign --> evaluate[evaluations.run]
    extract --> evaluate
    sets[(searchSet)] --> evaluate
    evaluate <--> judge[Claude judge]
    evaluate --> evaluations[(evaluation, evaluationEvidence)]
    evaluate --> alert[alert webhook]
    tenders & orgs & evaluations --> api[API, Hono] --> web[Web, React + MUI]
```

A Bun monorepo: `apps/worker` runs the pg-boss jobs, `apps/api` serves the data, and `apps/web` is the UI. `packages/sources`, `documents`, `companies` and `search-sets` hold the logic, each tested without a database; `packages/db` holds the schema and migrations (drizzle, Postgres 18).

### Register: sources

`notices.plan` runs hourly per source and queues a `notices.fetch-day` job for each day not loaded yet, and fetches the days still open (today and yesterday) again, as notices keep arriving for them. After downtime it catches up on every missed day. Raw notices are stored as they came (`rawNotice.payload`). Each source has an adapter that fetches a day, lists a notice's document links, and normalises it into one shape (`NormalizedNotice`): identifiers, title, description, lots, CPV codes, NUTS regions, buyers and winners with identifiers, legal type, size and address, and estimated and awarded values.

- **TED** ([search API](https://api.ted.europa.eu)): every notice with a German buyer (`buyer-country=DEU`), since eForms began.
- **Bekanntmachungsservice** ([oeffentlichevergabe.de](https://oeffentlichevergabe.de)): Germany's national notice service, with a daily export of every notice in eForms. Besides the EU notices it passes to TED, it holds national notices below the EU thresholds that never reach TED: about 6,200 of 22,300 notices in November 2026.

### Which platforms matter, and how they were found

The notices themselves say where their documents are: each eForms notice links its procurement documents (BT-15). `packages/sources/scripts/platform-census.ts` reads a month of the Bekanntmachungsservice export, takes each notice's document link, and groups the links by host and by the platform software the URL's shape points to. Many hosts run the same product, so one fetcher per product covers all of them. For November 2026, 15,609 of 22,266 notices (70%) linked their documents, across 129 hosts:

| Platform software | Share of notices with a link | Main hosts |
|---|---:|---|
| cosinex Vergabemarktplatz | 32.0% | dtvp.de, vergabemarktplatz.brandenburg.de, vergabe.niedersachsen.de, evergabe.nrw.de, +18 |
| Administration Intelligence (NetServer) | 13.6% | vergabe.autobahn.de, had.de, vergabekooperation.berlin, sachsen-vergabe.de, +33 |
| Subreport ELViS | 10.7% | subreport-elvis.de, subreport.de |
| evergabe.bieter | 8.7% | deutsche-evergabe.de, DB's bieterportal, Hamburg, Bayern, KfW |
| evergabe.de | 7.8% | evergabe.de |
| e-Vergabe des Bundes | 6.6% | evergabe-online.de |
| RIB | 6.0% | meinauftrag.rib.de |
| Deutsche eVergabe | 3.2% | deutsche-evergabe.de |
| long tail | 11.6% | 60+ hosts |

Eight products cover 88% of the notices that link documents. A fetcher exists for the largest, cosinex, a third of all linked notices; the others are recognised and queued, and wait for their fetcher (see *Limits*). To run the census again: `bun run --cwd packages/sources census:platforms --month 2026-11`.

**Private companies' tenders** (stretch goal 1). The register already holds private buyers where public law makes them publish: sector buyers (rail, energy, water) and companies under public control, which the EU and national rules cover. Among one day's notices, 466 of about 2,160 named a buyer with a company legal form. Most were state-owned (DB InfraGO, Die Autobahn GmbH, municipal utilities). Purely private buyers publish elsewhere, so the next sources to evaluate are:
- the same census run over the buyer side: which platforms private sector buyers use (DTVP and Subreport both carry private tenders);
- supplier portals of large companies (SAP Ariba, Coupa and Jaggaer networks, and the procurement pages of DAX companies), found by searching for `Lieferantenportal` or `Ausschreibung` with each company's name;
- commercial aggregators (DTAD, Deutsches Ausschreibungsblatt, bi-medien), which already appear in the long tail as hosts of document links;
- funding databases (förderkatalog.de, CORDIS), which name the private companies in publicly funded R&D projects, the Forschungszulage's own audience.

### Documents

`documents.plan` queues checks of due pages every 15 minutes. `documents.check` lists a page's files through its platform's fetcher, downloads new or changed ones into a content-addressed store, and records each version. `documents.extract` reads each file's text through Tika, with OCR for scans. A page is checked again daily until its tender's deadline, so changed documents come in too. Evidence points at a `documentVersion`, which never changes, so it stays true after the file is replaced.

### One tender across sources

`tenders.assign` puts each normalised notice into a tender. Notices are one tender when they share a procedure identifier (BT-04), a notice identifier (BT-701), or a tender page on a known platform. A notice linking two tenders merges them into the older one. For one day, 2,161 notices from both sources made 1,331 tenders, 772 of them from both sources. TED and the Bekanntmachungsservice share BT-04 and BT-701, so their copies meet without fuzzy matching. National notices without a procedure identifier meet through their platform page.

### Companies

`companies.assign` matches each notice's buyers and winners to an organisation by keys (`packages/companies`): a German or foreign VAT number, a commercial register number with its court (written several ways), a Leitweg-ID, or a buyer's own UUID; otherwise the name, normalised and with its legal form, at one postcode. A name without a postcode never joins a namesake elsewhere. A winner never takes the buyer's identifier, which some notices copy into every party. An organisation's kind (authority, public undertaking, private, unknown) comes from buyers' legal types, coded by TED or eForms-DE, and otherwise from a company form in the name. For one day: 3,290 mentions made 1,239 organisations, in about a second.

### Search sets

A search set is a JSON definition stored in the `searchSet` table and edited in the app, so adding or changing one needs no code. The shipped ones are in `packages/search-sets/definitions/`. The API adds those that are missing on start, and never overwrites a stored set with its file.

```jsonc
{
  "name": "Forschungszulage",
  "signals": {
    "terms": [{ "match": "forschung", "weight": 2 }, { "match": "f&e", "as": "word", "weight": 3 }, …],
    "cpv": [{ "code": "73000000", "weight": 3 }, { "code": "45000000", "weight": -3 }, …],
    "minScore": 2
  },
  "judge": {
    "model": "claude-haiku-5-5",
    "instructions": "The Forschungszulage is the German tax credit for research and development…",
    "questions": [{ "id": "new-knowledge", "question": "…" }, { "id": "uncertain-outcome", … }, { "id": "systematic", … }, { "id": "routine", … }, { "id": "purchase", … }],
    "match": { "allOf": ["new-knowledge", "uncertain-outcome", "systematic"], "noneOf": ["routine", "purchase"] }
  }
}
```

- **Forschungszulage** follows the law's three criteria (new knowledge, an uncertain outcome, a systematic approach) and rules out routine work and purchases of existing products.
- **Innovative Beschaffung** is the user-defined second set: tenders for new or innovative solutions (KI, digitalisation, pilots, innovation partnerships), written through the same editor.

Terms match as a whole `word` (so "ki" doesn't find "Kita"), a `prefix` ("prototyp" finds "Prototypen"), or a `part` of a compound ("forschung" finds "Auftragsforschung"). Negative weights push away what only looks similar: construction CPV codes, lab consumables, and standards bodies named *Forschungsgesellschaft* (FLL, FGSV).

### Categorisation

`evaluations.run` evaluates every tender against every set, newest first:

1. **Passages.** The tender's text is split into passages: each notice's title, description and lots (a text TED and the Bekanntmachungsservice share counts once), then each document cut into chunks of about 1,200 characters.
2. **Signals.** Each term found anywhere, and each CPV code a notice falls under, counts its weight once. A tender below the set's `minScore` is *below minimum*. This is cheap: 1,331 tenders against two sets take about 4 seconds.
3. **Judge.** A tender at or above the minimum goes to Claude (Haiku 5.5 by default), with structured JSON output. Claude reads every notice passage, then the document passages that carry the most term weight, then each document's opening, up to about 15k tokens. It answers each question yes or no with a reason, cites the passages it relied on, and quotes the sentence that shows its answer. A quote counts as evidence only when a cited passage contains it word for word.
4. **Match rule.** Yes to every `allOf`, to one `anyOf`, and to no `noneOf` gives *match*; otherwise *no match*.
5. **Evidence.** Each term and CPV hit and each cited passage is stored with its source: the notice and its field, or the document version and its path.

A tender is evaluated again when its notices change, its documents' text changes (by the text's hash, so a re-exported PDF with the same text is not), or the set's definition changes (by its hash). The job runs after each loaded day and each extracted document, and every 10 minutes for sets edited in the app. If the API is busy the run stops and retries in 5 minutes; an answer that can't be used is kept as *judge failed* with its error. With the shipped sets, about 2% of tenders reach the judge (23 of 1,331 for the Forschungszulage on one day), each call reading up to about 15k tokens.

## Test cases

`bun test` runs 217 tests across 26 files; none needs a database or network access. The fixtures are real notices, trimmed. The cases below were chosen because each is a way the register or a result goes wrong in real data.

| Case | Why it was chosen | What it shows |
|---|---|---|
| One notice from TED and its copy from the Bekanntmachungsservice (`sources/tests/oeffentlichevergabe/normalize.test.ts`) | The same tender on two sources must be one record | Both normalise to the same notice, so they share their keys and become one tender |
| An award with four winners of one framework lot; a winner named once per lot; a field list shorter than the names (`sources/tests/ted/normalize.test.ts`) | TED gives parties as parallel lists, and a missing value shifts every later one onto the wrong company | Winners are counted once, and a misaligned field is dropped rather than shifted |
| Values of -3, 0 and 1 EUR | Buyers who withhold a value write placeholders | They count as no value, so filters and sums aren't skewed |
| Department names, GmbH & Co. KG against its GmbH, names cut off at 35 characters, VAT numbers with suffixes, register courts written as B, Berlin or Charlottenburg (`companies/tests`) | The ways one company is spelled across notices | Spellings of one company meet; a GmbH & Co. KG stays apart from its GmbH; a register number without its court is no key, since every court counts from 1 |
| A buyer's identifier (a Leitweg-ID, in real data) copied to the winner (`worker/tests/companies/plan.test.ts`) | Found on real data, where it merged contractors into their client | A winner given its buyer's identifier is matched by its name alone |
| "ki" against "Kita", "prototyp" against "Prototypen", "forschung" in "Auftragsforschung", "stand der technik" across a line break (`search-sets/tests/signals.test.ts`) | German compounds make naive substring search either too loose or too strict | The three term modes find what they should and nothing else |
| A research contract against a construction contract that mentions "Entwicklung" | The two most common shapes above and below the line | CPV weights decide: 73 adds, 45 subtracts |
| Tree care citing the "Forschungsgesellschaft Landschaftsentwicklung Landschaftsbau" (`worker/tests/evaluations/result.test.ts`) | A real false positive: the standards body's name holds both "forschung" and "entwicklung" | It now stays below the minimum and never costs a judge call |
| Yes to the R&D criteria but also yes to *purchase*; a judge answer missing a question; a made-up quote | The judge can be inconsistent or invent text | `noneOf` overrides; an incomplete answer is *judge failed*, not a guess; a quote the passages don't hold is not kept as evidence |
| A 200-section document with the relevant passage at section 150 | Documents are long; the judge reads a budget | The passage that carries the weight is read even deep in the document |
| Days across month ends and downtime (`worker/tests/notices`) | Continuous loading must not skip or refetch days | Backfill, catch-up and re-fetching of open days |

Beyond the unit tests, the whole pipeline was run on a day of real notices (2 December 2026, both sources, documents from a cosinex page). The figures quoted above come from that run.

### Measuring categorisation quality

`packages/search-sets/labels/forschungszulage.csv` holds 29 notices from that day, labelled by reading them, each with the reason for its label: 6 R&D tenders and 23 that aren't, chosen to include the near misses (a Projektträger, a feasibility study for a business park, a quantum computer purchase). `bun run --filter @ignite/worker evaluations:measure forschungszulage` compares the stored results with these labels: signal recall (how many R&D tenders reach the judge), the judge's precision and recall, and each disagreement with its reason.

This measurement changed the definition: at `minScore` 3 the signals sent only 3 of the 6 R&D tenders to the judge. The missed ones were a DZSF research project, a BSI study on AI in secure software development, and a UBA ReFoPlan project. At 2 all six reach the judge, at the cost of 23 judge calls instead of 14. The judge's precision and recall need a run with an API key. The sample is small and labelled by one reader, so it shows where things fail rather than a rate to quote.

## Stretch goals

| Goal | State |
|---|---|
| Further sources for private companies' tenders | Evaluated above: what the register already covers, and where to look next |
| Rank companies per set, flag hot prospects | Prospects page and `/api/companies/prospects` |
| Filter by region, sector, value, date across companies | Results filters (NUTS prefix, CPV prefix, minimum value, date range, title) |
| Alert on new matches | Logged each run; posted to `ALERT_WEBHOOK_URL` |
| CSV export | `Export CSV` on Results, `/api/tenders/export.csv` |
| Measure categorisation quality | Labelled sample and `evaluations:measure` |

## Limits and next steps

- **Document fetchers.** Only cosinex (32% of notices with document links) has a fetcher. The other seven products are recognised, and their pages wait as pending. Administration Intelligence and Subreport would add another quarter.
- **Private is a legal form.** Kind *private* comes from the legal form, so state-owned GmbHs and AGs (DB InfraGO, Die Autobahn GmbH) count as private. The Prospects page should leave out companies whose buyer legal type says public undertaking, or use a list of state holdings.
- **Merges are never undone.** Tenders and organisations join as evidence arrives but never split. A wrong key merges for good until a rebuild (SQL below). Organisations without identifiers stay apart at different postcodes, so departments of one company can show up as several.
- **The judge's model is per set.** Haiku is cheap enough to judge every candidate. A set that needs more judgement can name a larger model in its definition. Batching the calls through the Message Batches API would halve the cost of a backfill.
- **Finding pending evaluations is a full scan.** It hashes every tender's inputs on each run, which takes about a second for a day of notices. For years of notices, a per-tender `inputsChangedAt` kept by the jobs would replace the scan.
- **OCR.** Tika hands images and image-only PDF pages to Tesseract (German and English, set in `tika-config.json`). A vision model may read scanned forms and drawings better.

## Operating

Jobs, their retries and errors are in `pgboss.job`; jobs out of retries move to the `*.failed` queues.

```sql
select name, state, retry_count, start_after, output from pgboss.job order by created_on desc limit 50;
select status, count(*) from "documentLink" group by 1;
select "extractStatus", "extractError", count(*) from "documentBlob" group by 1, 2;
select "searchSetKey", outcome, count(*) from evaluation group by 1, 2 order by 1, 2;
```

Tenders and organisations join as notices arrive and never split. After changing the rules, rebuild them; raising `normalizeVersion` (`apps/worker/src/tenders/assign.ts`) or `partiesVersion` (`apps/worker/src/companies/assign.ts`) reads everything again:

```sql
truncate "organisationMention", "organisationKey", organisation;
update "tenderNotice" set "partiesVersion" = null;
-- tenders too: truncate "tenderNotice", "tenderKey", tender, "organisationMention", "organisationKey", organisation cascade;
```

A shipped definition changed after its set was stored reaches the database through the app's editor, or by deleting the stored set so the API adds it again on start. To download the files of pending document pages to `downloads/`: `bun run --cwd apps/worker documents:download --limit 20`.

## The brief

A tool that keeps a register of German tender notices up to date, categorises every notice against search sets, and shows which private companies are behind the matches.

**Sources and register.** Load German notices from TED into your own register: start with a backfill of past notices, then keep loading new notices as they are published, without manual steps. Add further tender platforms as sources; find out which platforms matter and tell us how you found them. The same tender appearing on several sources is one record in the register. Fetch the original tender documents wherever a notice links to them and use their content in the evaluation, not only the notice text.

**Search sets.** A search set is a named set of criteria that defines what to look for. Search sets are configuration, not code: a user must be able to add or change a search set without changing the program. Build two search sets: Forschungszulage (signs of R&D and innovation work in the tender) and a second one that a user defines. The tool must handle any number of search sets.

**Categorisation and companies.** Categorise every notice against every search set, and for each result show the evidence: the passage and the document that led to it. Link notices to the private companies involved, in both roles: companies that issue tenders and companies that win them. The same company across notices and sources is one record. When someone enters a company name, show its notices, its role in each, the search set results, and how its matching activity develops over time. Display the results clearly. Define your own test cases, and tell us why you chose them and what they show.

**Going further.** Identify further sources for tenders issued by private companies; rank companies per search set and flag hot prospects; filter by region, sector, contract value or date across many companies; alert on new matching notices; export CSV; measure how good the categorisation is.
