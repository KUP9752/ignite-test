import { vValidator } from '@hono/valibot-validator';
import { db, sql, type EvaluationOutcome, type JudgeAnswer } from '@ignite/db';
import { parseSearchSetDefinition, searchSetKey } from '@ignite/search-sets';
import type { NormalizedNotice } from '@ignite/sources/adapter';
import { Hono } from 'hono';
import * as v from 'valibot';
import { csv } from './csv';

const isoDay = v.pipe(v.string(), v.isoDate());

/**
 * match: the judge said yes. candidates: every tender whose signals reached the set's minimum,
 * judged or not. all: every tender.
 */
export const outcomeFilters = ['match', 'candidates', 'all'] as const;

const listQuery = v.object({
    set: searchSetKey,
    outcome: v.optional(v.picklist(outcomeFilters), 'match'),
    q: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(200))),
    from: v.optional(isoDay),
    to: v.optional(isoDay),
    // a NUTS code or its start: DE2 is Bavaria, DE21 Upper Bavaria
    region: v.optional(v.pipe(v.string(), v.trim(), v.toUpperCase(), v.regex(/^[A-Z]{2}[0-9A-Z]{0,3}$/))),
    // a CPV code's leading digits: 73 is research and development
    cpv: v.optional(v.pipe(v.string(), v.trim(), v.regex(/^\d{2,8}$/))),
    minValue: v.optional(v.pipe(v.string(), v.toNumber(), v.minValue(0))),
    page: v.optional(v.pipe(v.string(), v.toNumber(), v.integer(), v.minValue(0)), '0'),
    pageSize: v.optional(v.pipe(v.string(), v.toNumber(), v.integer(), v.minValue(1), v.maxValue(500)), '50'),
});

type ListQuery = v.InferOutput<typeof listQuery>;

const validQuery = vValidator('query', listQuery, (result, c) => {
    if (!result.success) return c.json({ issues: result.issues.map(issue => ({ path: v.getDotPath(issue) ?? '', message: issue.message })) }, 400);
});

export type TenderRow = {
    id: string;
    title: string | null;
    latest: string;
    sources: string[];
    notices: number;
    buyers: string[];
    winners: string[];
    regions: string[];
    value: number | null;
    outcome: EvaluationOutcome;
    score: number;
    // the evidence that says most at a glance: the judge's reason for its first yes, or the terms that hit
    summary: string | null;
};

const outcomeCondition = (outcome: ListQuery['outcome']) => {
    if (outcome === 'match') return sql`e."outcome" = 'match'`;
    if (outcome === 'candidates') return sql`e."outcome" <> 'below-threshold'`;
    return sql`true`;
};

const listConditions = (query: ListQuery) => {
    const conditions = [sql`e."searchSetKey" = ${query.set}`, outcomeCondition(query.outcome)];
    if (query.q) conditions.push(sql`n."titles" ilike ${`%${query.q}%`}`);
    if (query.from) conditions.push(sql`n."latest" >= ${query.from}::date`);
    if (query.to) conditions.push(sql`n."latest" <= ${query.to}::date`);
    if (query.region) conditions.push(sql`exists (select 1 from unnest(n."regions") r where r like ${`${query.region}%`})`);
    if (query.cpv) conditions.push(sql`exists (select 1 from unnest(n."cpv") c where c like ${`${query.cpv}%`})`);
    if (query.minValue !== undefined) conditions.push(sql`n."value" >= ${query.minValue}`);
    return sql.join(conditions, sql` and `);
};

// one row per tender of its notices, newest first, so the title is the latest notice's
const noticeSummary = sql`
    select max(r."publishedOn") "latest",
        (array_agg(tn."notice"->>'title' order by r."publishedOn" desc) filter (where tn."notice" ? 'title'))[1] "title",
        string_agg(tn."notice"->>'title', ' ') "titles",
        array_agg(distinct r."source") "sources",
        count(*)::int "notices",
        array(select distinct x from "tenderNotice" t2, jsonb_array_elements_text(t2."notice"->'regions') x where t2."tenderId" = e."tenderId") "regions",
        array(select distinct x from "tenderNotice" t2, jsonb_array_elements_text(t2."notice"->'cpv') x where t2."tenderId" = e."tenderId") "cpv",
        max(coalesce((tn."notice"->'awardedValue'->>'amount')::numeric, (tn."notice"->'estimatedValue'->>'amount')::numeric))::float8 "value"
    from "tenderNotice" tn join "rawNotice" r on r."id" = tn."rawNoticeId"
    where tn."tenderId" = e."tenderId"`;

const partySummary = sql`
    select coalesce(array_agg(distinct o."name") filter (where m."role" = 'buyer'), '{}') "buyers",
        coalesce(array_agg(distinct o."name") filter (where m."role" = 'winner'), '{}') "winners"
    from "tenderNotice" tn
    join "organisationMention" m on m."rawNoticeId" = tn."rawNoticeId"
    join "organisation" o on o."id" = m."organisationId"
    where tn."tenderId" = e."tenderId"`;

const summary = sql`coalesce(
    (select a.value->>'reason' from jsonb_each(e."answers") a where (a.value->>'answer')::boolean order by a.key limit 1),
    (select string_agg(x."label", ', ' order by x."position") from "evaluationEvidence" x where x."evaluationId" = e."id" and x."kind" = 'term'))`;

const listTenders = async (query: ListQuery, limit: number, offset: number) => {
    const where = listConditions(query);
    const rows = (await db.execute(sql`
        select e."tenderId" "id", n."title", n."latest"::text "latest", n."sources", n."notices", p."buyers", p."winners", n."regions", n."value",
            e."outcome", e."score", ${summary} "summary"
        from "evaluation" e
        cross join lateral (${noticeSummary}) n
        cross join lateral (${partySummary}) p
        where ${where}
        order by (e."outcome" = 'match') desc, e."score" desc, n."latest" desc, e."tenderId"
        limit ${limit} offset ${offset}
    `)) as unknown as TenderRow[];

    const [{ total }] = (await db.execute(sql`
        select count(*)::int "total" from "evaluation" e cross join lateral (${noticeSummary}) n where ${where}
    `)) as unknown as [{ total: number }];

    return { rows, total };
};

export type NoticeDetail = {
    rawNoticeId: string;
    source: string;
    externalId: string;
    publishedOn: string;
    notice: NormalizedNotice;
    parties: { role: 'buyer' | 'winner'; organisationId: string; name: string; kind: string }[];
};

export type DocumentDetail = { documentFileId: string; documentVersionId: string | null; path: string; url: string; platform: string; extractStatus: string | null; characters: number | null };

export type EvidenceDetail = {
    kind: 'term' | 'cpv' | 'answer';
    label: string;
    weight: number | null;
    passage: string;
    rawNoticeId: string | null;
    noticeField: string | null;
    documentVersionId: string | null;
    documentPath: string | null;
};

export type EvaluationDetail = {
    searchSetKey: string;
    name: string;
    outcome: EvaluationOutcome;
    score: number;
    minScore: number;
    model: string | null;
    judgeError: string | null;
    passagesRead: number | null;
    passagesTotal: number;
    evaluatedAt: string;
    questions: { id: string; question: string; rule: 'allOf' | 'anyOf' | 'noneOf' | null; answer: JudgeAnswer | null }[];
    evidence: EvidenceDetail[];
};

const tenderDetail = async (id: string) => {
    const notices = (await db.execute(sql`
        select tn."rawNoticeId", r."source", r."externalId", r."publishedOn"::text "publishedOn", tn."notice",
            coalesce((select json_agg(json_build_object('role', m."role", 'organisationId', o."id", 'name', o."name", 'kind', o."kind") order by m."role", m."position")
                      from "organisationMention" m join "organisation" o on o."id" = m."organisationId" where m."rawNoticeId" = tn."rawNoticeId"), '[]') "parties"
        from "tenderNotice" tn join "rawNotice" r on r."id" = tn."rawNoticeId"
        where tn."tenderId" = ${id}
        order by r."publishedOn" desc, r."source"
    `)) as unknown as NoticeDetail[];
    if (notices.length === 0) return null;

    const documents = (await db.execute(sql`
        select distinct on (f."id") f."id" "documentFileId", v."id" "documentVersionId", f."path", l."url", l."platform",
            b."extractStatus", length(b."text") "characters"
        from "tenderNotice" tn
        join "noticeDocumentLink" nl on nl."rawNoticeId" = tn."rawNoticeId"
        join "documentLink" l on l."id" = nl."documentLinkId"
        join "documentFile" f on f."documentLinkId" = l."id" and f."removedAt" is null
        left join "documentBlob" b on b."sha256" = f."currentSha256"
        left join "documentVersion" v on v."documentFileId" = f."id" and v."sha256" = f."currentSha256"
        where tn."tenderId" = ${id}
        order by f."id", v."seenAt" desc
    `)) as unknown as DocumentDetail[];

    const pages = (await db.execute(sql`
        select distinct l."url", l."platform", l."status" from "tenderNotice" tn
        join "noticeDocumentLink" nl on nl."rawNoticeId" = tn."rawNoticeId"
        join "documentLink" l on l."id" = nl."documentLinkId"
        where tn."tenderId" = ${id}
    `)) as unknown as { url: string; platform: string; status: string }[];

    const evaluations = (await db.execute(sql`
        select e.*, e."evaluatedAt"::text "evaluatedAt", s."definition",
            coalesce((select json_agg(json_build_object('kind', x."kind", 'label', x."label", 'weight', x."weight", 'passage', x."passage",
                'rawNoticeId', x."rawNoticeId", 'noticeField', x."noticeField", 'documentVersionId', x."documentVersionId", 'documentPath', x."documentPath")
                order by x."position") from "evaluationEvidence" x where x."evaluationId" = e."id"), '[]') "evidence"
        from "evaluation" e join "searchSet" s on s."key" = e."searchSetKey"
        where e."tenderId" = ${id}
        order by s."key"
    `)) as unknown as (Omit<EvaluationDetail, 'name' | 'minScore' | 'questions'> & { answers: Record<string, JudgeAnswer> | null; definition: unknown })[];

    return {
        id,
        notices,
        pages,
        documents: documents.sort((a, b) => a.path.localeCompare(b.path)),
        evaluations: evaluations.flatMap(({ definition, answers, ...evaluation }): EvaluationDetail[] => {
            const parsed = parseSearchSetDefinition(definition);
            if (!parsed.ok) return [];
            const { name, signals, judge } = parsed.definition;
            const ruleOf = (questionId: string) =>
                judge.match.allOf.includes(questionId) ? 'allOf' : judge.match.anyOf.includes(questionId) ? 'anyOf' : judge.match.noneOf.includes(questionId) ? 'noneOf' : null;
            return [{
                ...evaluation,
                name,
                minScore: signals.minScore,
                questions: judge.questions.map(({ id: questionId, question }) => ({ id: questionId, question, rule: ruleOf(questionId), answer: answers?.[questionId] ?? null })),
            }];
        }),
    };
};

const csvColumns = ['id', 'title', 'latest', 'outcome', 'score', 'buyers', 'winners', 'regions', 'value', 'sources', 'summary'] as const;

export const tenders = new Hono()
    .get('/', validQuery, async c => {
        const query = c.req.valid('query');
        const { rows, total } = await listTenders(query, query.pageSize, query.page * query.pageSize);
        return c.json({ rows, total }, 200);
    })
    .get('/export.csv', validQuery, async c => {
        const query = c.req.valid('query');
        const { rows } = await listTenders(query, 10_000, 0);
        c.header('Content-Type', 'text/csv; charset=utf-8');
        c.header('Content-Disposition', `attachment; filename="${query.set}-${query.outcome}.csv"`);
        return c.body(csv(csvColumns, rows.map(row => ({ ...row, buyers: row.buyers.join('; '), winners: row.winners.join('; '), regions: row.regions.join(' '), sources: row.sources.join(' ') }))));
    })
    .get('/:id', vValidator('param', v.object({ id: v.pipe(v.string(), v.uuid()) })), async c => {
        const detail = await tenderDetail(c.req.valid('param').id);
        if (!detail) return c.json({ issues: [{ path: 'id', message: 'No such tender' }] }, 404);
        return c.json(detail, 200);
    });
