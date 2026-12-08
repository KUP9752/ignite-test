import { db, rawNotice, sql } from '@ignite/db';
import { sourceAdapter } from '@ignite/sources';
import { isEmpty } from 'remeda';
import type { JobHandler } from '../boss';

/**
 * Fetches one day of one source into rawNotice. Safe to repeat: a notice is one row per
 * source and external id, and a refetch only rewrites a notice whose payload has changed.
 */
export const fetchNoticeDay: JobHandler<'notices.fetch-day'> = async ({ data: { source, day } }) => {
    const notices = await sourceAdapter(source).fetchDay(Temporal.PlainDate.from(day));

    if (isEmpty(notices)) {
        // nothing published that day, such as a weekend
        console.info(`[notices.fetch-day] ${source} ${day}: no notices`);
        return;
    }

    await db
        .insert(rawNotice)
        .values(notices)
        .onConflictDoUpdate({
            target: [rawNotice.source, rawNotice.externalId],
            set: { payload: sql`excluded."payload"`, fetchedAt: sql`now()` },
            // open days are fetched every hour: leave notices that haven't changed untouched
            setWhere: sql`${rawNotice.payload} is distinct from excluded."payload"`,
        });

    console.info(`[notices.fetch-day] ${source} ${day}: ${notices.length} notices`);
};
