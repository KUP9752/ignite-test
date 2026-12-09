import {
    and,
    db,
    eq,
    gt,
    inArray,
    isNull,
    lt,
    notInArray,
    or,
    rawNotice,
    sql,
    tender,
    tenderKey,
    tenderNotice,
} from '@ignite/db';
import { sourceAdapter, type NormalizedNotice } from '@ignite/sources';
import { isEmpty, unique } from 'remeda';
import { sendJob, type JobHandler } from '../boss';
import { noticeKeys, planTenders } from './plan';

/** Raise when a source's normalize reads notices differently: every stored notice is read again. */
export const normalizeVersion = 2;

const batchSize = 500;

// a job stops taking batches after this and queues the next one, so the backfill shows progress and survives restarts
const jobBudgetMs = 4 * 60_000;

type ReadNotice = { rawNoticeId: string; notice: NormalizedNotice; keys: string[] };

/** Stored notices not read yet, changed since they were read, or read by an older normalizeVersion. Oldest first. */
const pendingNotices = (skip: readonly string[]) =>
    db
        .select({ id: rawNotice.id, source: rawNotice.source, payload: rawNotice.payload })
        .from(rawNotice)
        .leftJoin(tenderNotice, eq(tenderNotice.rawNoticeId, rawNotice.id))
        .where(and(
            or(
                isNull(tenderNotice.rawNoticeId),
                gt(rawNotice.fetchedAt, tenderNotice.normalizedAt),
                lt(tenderNotice.version, normalizeVersion),
            ),
            isEmpty(skip) ? undefined : notInArray(rawNotice.id, [...skip]),
        ))
        .orderBy(rawNotice.publishedOn, rawNotice.id)
        .limit(batchSize);

/** Puts read notices into tenders by their keys, making, joining and merging tenders as the keys say. */
const storeTenders = (notices: readonly ReadNotice[]) =>
    db.transaction(async tx => {
        const keys = unique(notices.flatMap(notice => notice.keys));
        const storedKeys = await tx
            .select({ key: tenderKey.key, tenderId: tenderKey.tenderId, tenderCreatedAt: tender.createdAt })
            .from(tenderKey)
            .innerJoin(tender, eq(tender.id, tenderKey.tenderId))
            .where(inArray(tenderKey.key, keys));

        const groups = planTenders(notices, storedKeys).map(group => ({
            ...group,
            isNew: group.tenderId === undefined,
            tenderId: group.tenderId ?? crypto.randomUUID(),
        }));

        const created = groups.filter(group => group.isNew).map(group => ({ id: group.tenderId }));
        if (!isEmpty(created)) await tx.insert(tender).values(created);

        const merges = groups.filter(group => !isEmpty(group.mergedTenderIds));
        for (const { tenderId, mergedTenderIds } of merges) {
            await tx.update(tenderKey).set({ tenderId }).where(inArray(tenderKey.tenderId, mergedTenderIds));
            await tx.update(tenderNotice).set({ tenderId }).where(inArray(tenderNotice.tenderId, mergedTenderIds));
            await tx.delete(tender).where(inArray(tender.id, mergedTenderIds));
        }

        // every key a group had already points at its tender, after the merges
        await tx
            .insert(tenderKey)
            .values(groups.flatMap(({ keys: groupKeys, tenderId }) => groupKeys.map(key => ({ key, tenderId }))))
            .onConflictDoNothing();

        const tenderIds = new Map(groups.flatMap(({ rawNoticeIds, tenderId }) => rawNoticeIds.map(id => [id, tenderId])));
        await tx
            .insert(tenderNotice)
            .values(notices.map(({ rawNoticeId, notice }) => ({
                rawNoticeId,
                tenderId: tenderIds.get(rawNoticeId)!,
                notice,
                version: normalizeVersion,
            })))
            .onConflictDoUpdate({
                target: tenderNotice.rawNoticeId,
                set: {
                    tenderId: sql`excluded."tenderId"`,
                    notice: sql`excluded."notice"`,
                    version: sql`excluded."version"`,
                    normalizedAt: sql`now()`,
                    // read again, so its parties are matched again
                    partiesVersion: null,
                },
            });

        return { created: created.length, merged: merges.reduce((sum, group) => sum + group.mergedTenderIds.length, 0) };
    });

/**
 * Reads pending notices into one shape and puts each into its tender. One job at a time, so tenders
 * are made and merged by one writer. A notice its source can't read is logged and left for the next job.
 */
export const assignTenders: JobHandler<'tenders.assign'> = async () => {
    const started = Date.now();
    const unreadable: string[] = [];
    const totals = { notices: 0, created: 0, merged: 0 };

    while (Date.now() - started < jobBudgetMs) {
        const rows = await pendingNotices(unreadable);
        if (isEmpty(rows)) {
            console.info(`[tenders.assign] ${totals.notices} notices, ${totals.created} new tenders, ${totals.merged} merged; none left`);
            if (totals.notices > 0) {
                await sendJob('companies.assign', {}, { singletonKey: 'companies' });
                await sendJob('evaluations.run', {}, { singletonKey: 'evaluations' });
            }
            return;
        }

        const read = rows.flatMap(({ id, source, payload }): ReadNotice[] => {
            try {
                const adapter = sourceAdapter(source);
                const notice = adapter.normalize(payload);
                const keys = noticeKeys({ rawNoticeId: id, source, notice, documents: adapter.noticeDocuments?.(payload) });
                return [{ rawNoticeId: id, notice, keys }];
            } catch (error) {
                unreadable.push(id);
                console.warn(`[tenders.assign] notice ${id} of ${source} unreadable: ${error instanceof Error ? error.message : error}`);
                return [];
            }
        });
        if (isEmpty(read)) continue;

        const stored = await storeTenders(read);
        totals.notices += read.length;
        totals.created += stored.created;
        totals.merged += stored.merged;
    }

    console.info(`[tenders.assign] ${totals.notices} notices, ${totals.created} new tenders, ${totals.merged} merged; more to come`);
    await sendJob('tenders.assign', {}, { singletonKey: 'tenders' });
    await sendJob('companies.assign', {}, { singletonKey: 'companies' });
};
