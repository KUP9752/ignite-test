import { and, db, documentLink, eq, inArray, noticeDocumentLink, rawNotice, sql } from '@ignite/db';
import { linkKeyText } from '@ignite/documents';
import { sourceAdapter, type RawNoticeInput } from '@ignite/sources';
import { isEmpty, isNullish, unique } from 'remeda';
import { planNoticeLinks } from './plan';

const mustGet = <K, V>(map: ReadonlyMap<K, V>, key: K, what: string): V => {
    const value = map.get(key);
    if (value === undefined) throw new Error(`No ${what} for ${String(key)}`);
    return value;
};

/**
 * Links stored notices to the tender pages their documents are on. Safe to repeat.
 * A new page is due for a check now, unless restricted. A change notice that changed the documents
 * brings its pages' check forward once, when its link is first added: open days are fetched hourly.
 */
export const linkNoticeDocuments = async (source: string, notices: readonly RawNoticeInput[]) => {
    const { noticeDocuments } = sourceAdapter(source);
    if (isNullish(noticeDocuments)) return;

    const plan = planNoticeLinks(
        notices.map(({ externalId, payload }) => ({ externalId, documents: noticeDocuments(payload) })),
    );

    if (!isEmpty(plan.skipped)) {
        console.warn(`[documents.link] ${source}: not web addresses, skipped: ${plan.skipped.join(' | ')}`);
    }
    if (isEmpty(plan.links)) return;

    const result = await db.transaction(async tx => {
        await tx
            .insert(documentLink)
            .values(plan.links.map(({ restricted, ...key }): typeof documentLink.$inferInsert => ({
                ...key,
                status: restricted ? 'restricted' : 'pending',
                nextCheckAt: restricted ? null : new Date(), // mark null when in flight or unavailable
            })))
            .onConflictDoNothing();

        const keys = sql.join(
            plan.links.map(({ platform, host, tenderKey }) => sql`(${platform}, ${host}, ${tenderKey})`),
            sql`, `,
        );
        const linkRows = await tx
            .select({ id: documentLink.id, platform: documentLink.platform, host: documentLink.host, tenderKey: documentLink.tenderKey })
            .from(documentLink)
            .where(sql`(${documentLink.platform}, ${documentLink.host}, ${documentLink.tenderKey}) in (${keys})`);
        const linkIds = new Map(linkRows.map(row => [linkKeyText(row), row.id]));

        const noticeRows = await tx
            .select({ id: rawNotice.id, externalId: rawNotice.externalId })
            .from(rawNotice)
            .where(and(
                eq(rawNotice.source, source),
                inArray(rawNotice.externalId, unique(plan.noticeLinks.map(({ externalId }) => externalId))),
            ));
        const noticeIds = new Map(noticeRows.map(row => [row.externalId, row.id]));

        const pairs = plan.noticeLinks.map(pair => ({
            rawNoticeId: mustGet(noticeIds, pair.externalId, 'stored notice'),
            documentLinkId: mustGet(linkIds, pair.linkKey, 'document link'),
            publishedUrl: pair.publishedUrl,
            restricted: pair.restricted,
            documentsChanged: pair.documentsChanged,
        }));

        const added = await tx
            .insert(noticeDocumentLink)
            .values(pairs.map(({ documentsChanged, ...pair }) => pair))
            .onConflictDoNothing()
            .returning({ rawNoticeId: noticeDocumentLink.rawNoticeId, documentLinkId: noticeDocumentLink.documentLinkId });

        const changedPairs = new Set(
            pairs.filter(pair => pair.documentsChanged).map(pair => `${pair.rawNoticeId}\n${pair.documentLinkId}`),
        );
        const changedLinkIds = unique(
            added
                .filter(pair => changedPairs.has(`${pair.rawNoticeId}\n${pair.documentLinkId}`))
                .map(pair => pair.documentLinkId),
        );
        if (!isEmpty(changedLinkIds)) {
            await tx
                .update(documentLink)
                .set({ nextCheckAt: sql`now()` }) // chaned doc shuold repull/download
                .where(and(inArray(documentLink.id, changedLinkIds), sql`${documentLink.status} <> 'restricted'`));
        }

        return { pages: linkRows.length, added: added.length, changed: changedLinkIds.length };
    });

    console.info(
        `[documents.link] ${source}: ${result.pages} pages, ${result.added} new notice links, ${result.changed} pages with changed documents`,
    );
};
