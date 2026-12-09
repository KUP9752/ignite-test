import { scheduleJob, sendJob, workQueue } from '../boss';
import { checkDocumentPage, giveUpCheck } from './check';
import { extractDocumentText, giveUpExtraction, queuePendingExtractions } from './extract';
import { planDocumentChecks } from './planChecks';

// pages fall due as notices link them and as their checks set the next one
const planCron = '*/15 * * * *';

// checks this process runs at once, kept low to go easy on the platforms
const checkConcurrency = 2;

// Tika parses one file per thread and OCR is slow, so a few at a time keeps it responsive
const extractConcurrency = 2;

/** Works the document queues and plans checks and extractions every 15 minutes, and once now. */
export const startDocumentJobs = async () => {
    await workQueue('documents.plan', {}, async job => {
        await planDocumentChecks(job);
        await queuePendingExtractions();
    });
    await workQueue('documents.check', { localConcurrency: checkConcurrency }, checkDocumentPage, giveUpCheck);
    await workQueue('documents.extract', { localConcurrency: extractConcurrency }, extractDocumentText, giveUpExtraction);

    await scheduleJob('documents.plan', planCron, {}, { singletonKey: 'documents' });
    await sendJob('documents.plan', {}, { singletonKey: 'documents' });
};
