import { sendJob, workQueue } from '../boss';
import { assignTenders } from './assign';

/** Works the tender queue, and reads now whatever was stored before the worker started. */
export const startTenderJobs = async () => {
    await workQueue('tenders.assign', {}, assignTenders);
    await sendJob('tenders.assign', {}, { singletonKey: 'tenders' });
};
