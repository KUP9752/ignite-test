import { and, db, documentLink, inArray, sql } from '@ignite/db';
import { platformFetchers } from '@ignite/documents';
import { isEmpty } from 'remeda';
import { insertJobs, type JobHandler } from '../boss';

// the most due pages a run queues; while those wait, the next runs find the same pages and queue nothing new
const batchSize = 100;

// the most pages ever checked, so a run stores a sample of the documents; checked pages keep being checked again
const pageLimit = Number(process.env['DOCUMENT_PAGE_LIMIT'] ?? 50);

/**
 * Queues a check for each page whose next check has come, on a platform that has a fetcher.
 * A page of any other platform stays due, so it is checked once its platform gets a fetcher.
 */
export const planDocumentChecks: JobHandler<'documents.plan'> = async () => {
    const dueOnSupportedPlatform = and(
        sql`${documentLink.nextCheckAt} <= now()`,
        inArray(documentLink.platform, platformFetchers.map(({ platform }) => platform)),
    );

    const [counted] = await db
        .select({ checked: sql<number>`count(*)::int` })
        .from(documentLink)
        .where(sql`${documentLink.lastCheckedAt} is not null`);
    const room = Math.min(batchSize, Math.max(0, pageLimit - (counted?.checked ?? 0)));

    const rechecks = await db
        .select({ id: documentLink.id })
        .from(documentLink)
        .where(and(dueOnSupportedPlatform, sql`${documentLink.lastCheckedAt} is not null`))
        .orderBy(documentLink.nextCheckAt, documentLink.id)
        .limit(batchSize);

    // ordered the same way every run, so pages queued but not checked yet are found again rather than more
    const firstChecks = room === 0 ? [] : await db
        .select({ id: documentLink.id })
        .from(documentLink)
        .where(and(dueOnSupportedPlatform, sql`${documentLink.lastCheckedAt} is null`))
        .orderBy(documentLink.nextCheckAt, documentLink.id)
        .limit(room);

    const due = [...rechecks, ...firstChecks];
    if (!isEmpty(due)) {
        // one job per page: a page still queued or running is skipped
        await insertJobs('documents.check', due.map(({ id }) => ({ data: { documentLinkId: id }, singletonKey: id })));
    }

    console.info(`[documents.plan] ${rechecks.length} checks again, ${firstChecks.length} first checks (limit ${pageLimit} pages)`);
};
