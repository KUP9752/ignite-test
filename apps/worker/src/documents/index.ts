import { scheduleJob, sendJob, workQueue } from '../boss';
import { checkDocumentPage } from './check';
import { planDocumentChecks } from './planChecks';

// pages fall due as notices link them and as their checks set the next one
const planCron = '*/15 * * * *';

// checks this process runs at once, kept low to go easy on the platforms
const checkConcurrency = 2;

/** Works the document queues and plans the due checks every 15 minutes, and once now. */
export const startDocumentJobs = async () => {
    await workQueue('documents.plan', {}, planDocumentChecks);
    await workQueue('documents.check', { localConcurrency: checkConcurrency }, checkDocumentPage);

    await scheduleJob('documents.plan', planCron, {}, { singletonKey: 'documents' });
    await sendJob('documents.plan', {}, { singletonKey: 'documents' });
};
