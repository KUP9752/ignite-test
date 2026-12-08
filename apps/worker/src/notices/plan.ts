import { db, eq, sourceCursor, sql } from '@ignite/db';
import { sourceAdapter } from '@ignite/sources';
import { fromDrizzle } from 'pg-boss';
import { isEmpty } from 'remeda';
import { insertJobs, type JobHandler } from '../boss';
import { noticeTimeZone, planDays } from './days';

/**
 * Queues a fetch-day job for every day the source still needs and moves its cursor.
 * Both happen in one transaction: the jobs are queued only if the cursor moves, and the other way round.
 */
export const planNotices: JobHandler<'notices.plan'> = async ({ data: { source } }) => {
    const { startDay } = sourceAdapter(source);
    const today = Temporal.Now.plainDateISO(noticeTimeZone);

    // transaction so the moving of the cursor is atomic and rolled back on cancellation/faliure
    const plan = await db.transaction(async tx => {
        const [cursor] = await tx
            .select({ lastLoadedOn: sourceCursor.lastLoadedOn })
            .from(sourceCursor)
            .where(eq(sourceCursor.source, source));

        const plan = planDays({ startDay, lastLoadedOn: cursor?.lastLoadedOn, today });

        if (!isEmpty(plan.days)) {
            const jobs = plan.days.map(day => ({
                data: { source, day },
                singletonKey: `${source}:${day}`
            }));
            // one job per key, so a day still queued or running from an earlier run is skipped
            await insertJobs('notices.fetch-day', jobs, { db: fromDrizzle(tx, sql) });
        }

        await tx
            .insert(sourceCursor)
            .values({ source, lastLoadedOn: plan.lastLoadedOn })
            .onConflictDoUpdate({
                target: sourceCursor.source,
                set: { lastLoadedOn: plan.lastLoadedOn, updatedAt: sql`now()` },
            });

        return plan;
    });

    console.info(`[notices.plan] ${source}: ${plan.days.length} days queued, loaded through ${plan.lastLoadedOn}`);
};
