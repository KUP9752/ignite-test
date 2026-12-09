import { organisationKind } from '@ignite/companies';
import {
    db,
    eq,
    inArray,
    isNull,
    lt,
    or,
    organisation,
    organisationKey,
    organisationMention,
    sql,
    tenderNotice,
} from '@ignite/db';
import { isEmpty, unique } from 'remeda';
import { sendJob, type JobHandler } from '../boss';
import { groupByKeys } from '../grouping';
import { noticeMentions, type Mention } from './plan';

/** Raise when partyKeys or organisationKind change: every notice's parties are matched again. */
export const partiesVersion = 1;

const batchSize = 500;

// a job stops taking batches after this and queues the next one
const jobBudgetMs = 4 * 60_000;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const pendingNotices = () =>
    db
        // as text: a Date keeps milliseconds, and the stored time has microseconds
        .select({ rawNoticeId: tenderNotice.rawNoticeId, notice: tenderNotice.notice, normalizedAt: sql<string>`${tenderNotice.normalizedAt}::text` })
        .from(tenderNotice)
        .where(or(isNull(tenderNotice.partiesVersion), lt(tenderNotice.partiesVersion, partiesVersion)))
        .orderBy(tenderNotice.rawNoticeId)
        .limit(batchSize);

// the name and kind its mentions give most often; a kind a buyer's legal type gives outranks one read from a name
const summarize = (tx: Transaction, organisationIds: string[]) =>
    tx.update(organisation)
        .set({
            // names come with line breaks inside them: shown on one line
            name: sql`(
                select regexp_replace(trim(m."name"), '[[:space:]]+', ' ', 'g') spelled from ${organisationMention} m
                where m."organisationId" = ${organisation.id}
                group by spelled order by count(*) desc, spelled limit 1)`,
            kind: sql`coalesce(
                (select m."kind" from ${organisationMention} m
                 where m."organisationId" = ${organisation.id} and m."legalType" is not null and m."kind" <> 'unknown'
                 group by m."kind" order by count(*) desc, m."kind" limit 1),
                (select m."kind" from ${organisationMention} m
                 where m."organisationId" = ${organisation.id} and m."kind" <> 'unknown'
                 group by m."kind" order by count(*) desc, m."kind" limit 1),
                'unknown')`,
        })
        .where(inArray(organisation.id, organisationIds));

/** Matches the notices' parties to organisations by their keys, making, joining and merging organisations. */
const storeOrganisations = (notices: { rawNoticeId: string; normalizedAt: string }[], mentions: readonly Mention[]) =>
    db.transaction(async tx => {
        // a mention without a key (a withheld name and no identifier) can't be matched and isn't kept
        const keyed = mentions.filter(mention => !isEmpty(mention.keys));
        const keys = unique(keyed.flatMap(mention => mention.keys));
        const storedKeys = isEmpty(keys) ? [] : await tx
            .select({ key: organisationKey.key, ownerId: organisationKey.organisationId, ownerCreatedAt: organisation.createdAt })
            .from(organisationKey)
            .innerJoin(organisation, eq(organisation.id, organisationKey.organisationId))
            .where(inArray(organisationKey.key, keys));

        const byId = new Map(keyed.map(mention => [mention.id, mention]));
        const groups = groupByKeys(keyed, storedKeys).map(group => ({
            ...group,
            isNew: group.ownerId === undefined,
            organisationId: group.ownerId ?? crypto.randomUUID(),
        }));

        const created = groups
            .filter(group => group.isNew)
            .map(group => ({ id: group.organisationId, name: byId.get(group.ids[0]!)!.party.name }));
        if (!isEmpty(created)) await tx.insert(organisation).values(created);

        const merges = groups.filter(group => !isEmpty(group.mergedOwnerIds));
        for (const { organisationId, mergedOwnerIds } of merges) {
            await tx.update(organisationKey).set({ organisationId }).where(inArray(organisationKey.organisationId, mergedOwnerIds));
            await tx.update(organisationMention).set({ organisationId }).where(inArray(organisationMention.organisationId, mergedOwnerIds));
            await tx.delete(organisation).where(inArray(organisation.id, mergedOwnerIds));
        }

        if (!isEmpty(groups)) {
            await tx
                .insert(organisationKey)
                .values(groups.flatMap(({ keys: groupKeys, organisationId }) => groupKeys.map(key => ({ key, organisationId }))))
                .onConflictDoNothing();
        }

        // a notice matched again replaces its mentions; an organisation left with none of them goes
        const replaced = await tx
            .delete(organisationMention)
            .where(inArray(organisationMention.rawNoticeId, notices.map(notice => notice.rawNoticeId)))
            .returning({ organisationId: organisationMention.organisationId });

        const organisationIds = new Map(groups.flatMap(({ ids, organisationId }) => ids.map(id => [id, organisationId])));
        if (!isEmpty(keyed)) {
            await tx.insert(organisationMention).values(keyed.map(({ id, rawNoticeId, role, position, party }) => ({
                rawNoticeId,
                role,
                position,
                organisationId: organisationIds.get(id)!,
                name: party.name,
                identifier: party.identifier,
                legalType: party.legalType,
                size: party.size,
                city: party.city,
                postCode: party.postCode,
                country: party.country,
                website: party.website,
                kind: organisationKind(party),
            })));
        }

        const kept = new Set(organisationIds.values());
        const left = unique(replaced.map(row => row.organisationId)).filter(id => !kept.has(id));
        if (!isEmpty(left)) {
            await tx.delete(organisation).where(sql`${inArray(organisation.id, left)} and not exists (
                select 1 from ${organisationMention} m where m."organisationId" = ${organisation.id})`);
        }

        // a notice tenders.assign read again meanwhile keeps a null partiesVersion, and is matched again
        const read = sql.join(notices.map(({ rawNoticeId, normalizedAt }) => sql`(${rawNoticeId}::uuid, ${normalizedAt}::timestamptz)`), sql`, `);
        await tx
            .update(tenderNotice)
            .set({ partiesVersion })
            .where(sql`(${tenderNotice.rawNoticeId}, ${tenderNotice.normalizedAt}) in (${read})`);

        const touched = unique(groups.map(group => group.organisationId));
        if (!isEmpty(touched)) await summarize(tx, touched);

        return { mentions: keyed.length, created: created.length, merged: merges.reduce((sum, group) => sum + group.mergedOwnerIds.length, 0) };
    });

/** Matches the buyers and winners of notices not matched yet, or read again since, to organisations. One job at a time. */
export const assignCompanies: JobHandler<'companies.assign'> = async () => {
    const started = Date.now();
    const totals = { notices: 0, mentions: 0, created: 0, merged: 0 };
    const report = (end: string) =>
        console.info(`[companies.assign] ${totals.notices} notices, ${totals.mentions} mentions, ${totals.created} new organisations, ${totals.merged} merged; ${end}`);

    while (Date.now() - started < jobBudgetMs) {
        const notices = await pendingNotices();
        if (isEmpty(notices)) return report('none left');

        const stored = await storeOrganisations(notices, notices.flatMap(({ rawNoticeId, notice }) => noticeMentions(rawNoticeId, notice)));
        totals.notices += notices.length;
        totals.mentions += stored.mentions;
        totals.created += stored.created;
        totals.merged += stored.merged;
    }

    report('more to come');
    await sendJob('companies.assign', {}, { singletonKey: 'companies' });
};
