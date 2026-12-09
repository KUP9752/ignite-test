import { vValidator } from '@hono/valibot-validator';
import { db, sql, type EvaluationOutcome } from '@ignite/db';
import { searchSetKey } from '@ignite/search-sets';
import { Hono } from 'hono';
import * as v from 'valibot';

export const organisationKinds = ['private', 'public-undertaking', 'authority', 'unknown'] as const;

const issues = (result: { issues: v.BaseIssue<unknown>[] }) => ({ issues: result.issues.map(issue => ({ path: v.getDotPath(issue) ?? '', message: issue.message })) });

const searchQuery = v.object({
    q: v.pipe(v.string(), v.trim(), v.minLength(2, 'Enter at least 2 characters'), v.maxLength(200)),
    kind: v.optional(v.picklist(organisationKinds)),
});

export type CompanyHit = {
    id: string;
    name: string;
    kind: string;
    city: string | null;
    asBuyer: number;
    asWinner: number;
    matches: number;
};

/** Organisations whose name contains the text or comes close to it, closest first. */
const searchCompanies = async ({ q, kind }: v.InferOutput<typeof searchQuery>) =>
    (await db.execute(sql`
        select o."id", o."name", o."kind",
            (select m."city" from "organisationMention" m where m."organisationId" = o."id" and m."city" is not null group by 1 order by count(*) desc limit 1) "city",
            (select count(distinct m."rawNoticeId")::int from "organisationMention" m where m."organisationId" = o."id" and m."role" = 'buyer') "asBuyer",
            (select count(distinct m."rawNoticeId")::int from "organisationMention" m where m."organisationId" = o."id" and m."role" = 'winner') "asWinner",
            (select count(distinct e."tenderId")::int from "organisationMention" m
             join "tenderNotice" tn on tn."rawNoticeId" = m."rawNoticeId"
             join "evaluation" e on e."tenderId" = tn."tenderId" and e."outcome" = 'match'
             where m."organisationId" = o."id") "matches"
        from "organisation" o
        where (o."name" ilike ${`%${q}%`} or ${q} <% o."name")
            ${kind ? sql`and o."kind" = ${kind}` : sql``}
        order by (o."name" ilike ${`${q}%`}) desc, word_similarity(${q}, o."name") desc, o."name"
        limit 25
    `)) as unknown as CompanyHit[];

export type CompanyNotice = {
    rawNoticeId: string;
    tenderId: string;
    source: string;
    publishedOn: string;
    noticeType: string | null;
    title: string | null;
    roles: ('buyer' | 'winner')[];
    // the tender's result in every search set
    results: Record<string, { outcome: EvaluationOutcome; score: number }>;
};

export type ActivityMonth = {
    month: string;
    asBuyer: number;
    asWinner: number;
    // tenders of the month that matched, by search set
    matches: Record<string, number>;
};

const companyDetail = async (id: string) => {
    const [company] = (await db.execute(sql`
        select o."id", o."name", o."kind",
            array(select k."key" from "organisationKey" k where k."organisationId" = o."id" and k."key" not like 'name:%' order by 1) "identifiers",
            array(select distinct m."name" from "organisationMention" m where m."organisationId" = o."id" order by 1) "spellings",
            array(select distinct concat_ws(' ', m."postCode", m."city") from "organisationMention" m where m."organisationId" = o."id" and m."city" is not null order by 1) "places",
            (select m."size" from "organisationMention" m where m."organisationId" = o."id" and m."size" is not null group by 1 order by count(*) desc limit 1) "size",
            (select m."website" from "organisationMention" m where m."organisationId" = o."id" and m."website" is not null group by 1 order by count(*) desc limit 1) "website"
        from "organisation" o where o."id" = ${id}
    `)) as unknown as { id: string; name: string; kind: string; identifiers: string[]; spellings: string[]; places: string[]; size: string | null; website: string | null }[];
    if (!company) return null;

    const notices = (await db.execute(sql`
        select tn."rawNoticeId", tn."tenderId", r."source", r."publishedOn"::text "publishedOn",
            tn."notice"->>'noticeType' "noticeType", tn."notice"->>'title' "title",
            array_agg(distinct m."role") "roles",
            coalesce((select json_object_agg(e."searchSetKey", json_build_object('outcome', e."outcome", 'score', e."score"))
                      from "evaluation" e where e."tenderId" = tn."tenderId"), '{}') "results"
        from "organisationMention" m
        join "tenderNotice" tn on tn."rawNoticeId" = m."rawNoticeId"
        join "rawNotice" r on r."id" = m."rawNoticeId"
        where m."organisationId" = ${id}
        group by tn."rawNoticeId", r."id"
        order by r."publishedOn" desc, tn."rawNoticeId"
    `)) as unknown as CompanyNotice[];

    const activity = (await db.execute(sql`
        with notices as (
            select distinct date_trunc('month', r."publishedOn")::date "month", m."role", tn."tenderId", m."rawNoticeId"
            from "organisationMention" m
            join "tenderNotice" tn on tn."rawNoticeId" = m."rawNoticeId"
            join "rawNotice" r on r."id" = m."rawNoticeId"
            where m."organisationId" = ${id}
        ),
        months as (select generate_series(min("month"), max("month"), interval '1 month')::date "month" from notices)
        select to_char(mo."month", 'YYYY-MM') "month",
            (select count(distinct n."rawNoticeId")::int from notices n where n."month" = mo."month" and n."role" = 'buyer') "asBuyer",
            (select count(distinct n."rawNoticeId")::int from notices n where n."month" = mo."month" and n."role" = 'winner') "asWinner",
            coalesce((select json_object_agg(s."key", (select count(distinct n."tenderId") from notices n
                        join "evaluation" e on e."tenderId" = n."tenderId" and e."searchSetKey" = s."key" and e."outcome" = 'match'
                        where n."month" = mo."month"))
                      from "searchSet" s), '{}') "matches"
        from months mo order by mo."month"
    `)) as unknown as ActivityMonth[];

    return { ...company, notices, activity };
};

const prospectsQuery = v.object({
    set: searchSetKey,
    // the window recent matches are counted in, against the same length before it
    months: v.optional(v.pipe(v.string(), v.toNumber(), v.integer(), v.minValue(1), v.maxValue(60)), '6'),
});

export type Prospect = {
    id: string;
    name: string;
    kind: string;
    matches: number;
    recent: number;
    before: number;
    asBuyer: number;
    asWinner: number;
    lastMatch: string;
    hot: boolean;
};

/**
 * Private companies ranked by the tenders they took part in that matched the set, as buyer or winner.
 * Hot: more matches in the latest window than in the one before, and at least two. The windows end
 * at the newest notice stored, so a register that stopped loading still compares like with like.
 */
const prospects = async ({ set, months }: v.InferOutput<typeof prospectsQuery>) =>
    (await db.execute(sql`
        with latest as (select max("publishedOn") "day" from "rawNotice"),
        matched as (
            select m."organisationId", m."role", e."tenderId", max(r."publishedOn") "day"
            from "evaluation" e
            join "tenderNotice" tn on tn."tenderId" = e."tenderId"
            join "rawNotice" r on r."id" = tn."rawNoticeId"
            join "organisationMention" m on m."rawNoticeId" = tn."rawNoticeId"
            where e."searchSetKey" = ${set} and e."outcome" = 'match'
            group by 1, 2, 3
        ),
        ranked as (
            select o."id", o."name", o."kind",
                count(distinct x."tenderId")::int "matches",
                count(distinct x."tenderId") filter (where x."day" > l."day" - make_interval(months => ${months}))::int "recent",
                count(distinct x."tenderId") filter (where x."day" <= l."day" - make_interval(months => ${months})
                                                       and x."day" > l."day" - make_interval(months => ${months * 2}))::int "before",
                count(distinct x."tenderId") filter (where x."role" = 'buyer')::int "asBuyer",
                count(distinct x."tenderId") filter (where x."role" = 'winner')::int "asWinner",
                max(x."day")::text "lastMatch"
            from matched x join "organisation" o on o."id" = x."organisationId" cross join latest l
            where o."kind" = 'private'
            group by o."id", o."name", o."kind"
        )
        select *, ("recent" > "before" and "recent" >= 2) "hot" from ranked
        order by "hot" desc, "recent" desc, "matches" desc, "name"
        limit 100
    `)) as unknown as Prospect[];

export const companies = new Hono()
    .get('/', vValidator('query', searchQuery, (result, c) => { if (!result.success) return c.json(issues(result), 400); }), async c =>
        c.json(await searchCompanies(c.req.valid('query')), 200))
    .get('/prospects', vValidator('query', prospectsQuery, (result, c) => { if (!result.success) return c.json(issues(result), 400); }), async c =>
        c.json(await prospects(c.req.valid('query')), 200))
    .get('/:id', vValidator('param', v.object({ id: v.pipe(v.string(), v.uuid()) })), async c => {
        const detail = await companyDetail(c.req.valid('param').id);
        if (!detail) return c.json({ issues: [{ path: 'id', message: 'No such company' }] }, 404);
        return c.json(detail, 200);
    });
