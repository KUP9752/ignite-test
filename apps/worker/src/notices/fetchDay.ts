import { db, rawNotice, sql } from '@ignite/db';
import { sourceAdapter } from '@ignite/sources';
import { isEmpty } from 'remeda';
import { sendJob, type JobHandler } from '../boss';
import { linkNoticeDocuments } from '../documents/link';

/**
 * Fetches one day of one source into rawNotice. Safe to repeat: a notice is one row per
 * source and external id, and a refetch only rewrites a notice whose payload has changed.
 */
export const fetchNoticeDay: JobHandler<'notices.fetch-day'> = async ({ data: { source, day } }) => {
    const notices = await sourceAdapter(source).fetchDay(day);

    if (isEmpty(notices)) {
        console.info(`[notices.fetch-day] ${source} ${day}: no notices`);
        return;
    }

    await db
        .insert(rawNotice)
        .values(notices)
        // new: insert
        // already in with same payload, skip
        // already in with new payload, update
        .onConflictDoUpdate({
            target: [rawNotice.source, rawNotice.externalId],
            set: { payload: sql`excluded."payload"`, fetchedAt: sql`now()` },
            setWhere: sql`${rawNotice.payload} is distinct from excluded."payload"`,
        });

    console.info(`[notices.fetch-day] ${source} ${day}: ${notices.length} notices`);

    await linkNoticeDocuments(source, notices);
    await sendJob('tenders.assign', {}, { singletonKey: 'tenders' });
};
