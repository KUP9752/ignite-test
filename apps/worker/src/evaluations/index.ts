import { scheduleJob, sendJob, workQueue } from '../boss';
import { runEvaluations } from './evaluate';

// picks up search sets changed through the API, which has no queue of its own
const runCron = '*/10 * * * *';

/** Works the evaluation queue every 10 minutes and whenever tenders or document texts change, and once now. */
export const startEvaluationJobs = async () => {
    await workQueue('evaluations.run', {}, runEvaluations);
    await scheduleJob('evaluations.run', runCron, {}, { singletonKey: 'evaluations' });
    await sendJob('evaluations.run', {}, { singletonKey: 'evaluations' });
};
