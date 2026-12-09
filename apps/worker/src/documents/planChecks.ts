import { and, db, documentLink, inArray, sql } from '@ignite/db';
import { platformFetchers } from '@ignite/documents';
import { isEmpty } from 'remeda';
import { insertJobs, type JobHandler } from '../boss';

// the most due pages a run queues; while those wait, the next runs find the same pages and queue nothing new
const batchSize = 100;

/**
 * Queues a check for each page whose next check has come, on a platform that has a fetcher.
 * A page of any other platform stays due, so it is checked once its platform gets a fetcher.
 */
export const planDocumentChecks: JobHandler<'documents.plan'> = async () => {
    const due = await db
        .select({ id: documentLink.id })
        .from(documentLink)
        .where(and(
            sql`${documentLink.nextCheckAt} <= now()`,
            inArray(documentLink.platform, platformFetchers.map(({ platform }) => platform)),
        ))
        .orderBy(documentLink.nextCheckAt)
        .limit(batchSize);

    if (!isEmpty(due)) {
        // one job per page: a page still queued or running is skipped
        await insertJobs('documents.check', due.map(({ id }) => ({ data: { documentLinkId: id }, singletonKey: id })));
    }

    console.info(`[documents.plan] ${due.length} pages due`);
};
