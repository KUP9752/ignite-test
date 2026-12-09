import { sourceAdapters } from '@ignite/sources';
import { scheduleJob, sendJob, workQueue } from '../boss';
import { fetchNoticeDay } from './fetchDay';
import { planNotices } from './plan';

// TED publishes a new issue each working day; planning hourly loads it within the hour
const planCron = '0 * * * *';

// fetch-day jobs this process runs at once, kept low to go easy on the sources' APIs
const fetchConcurrency = 2;

/** Works the notice queues and plans every source hourly, and once now. */
export const startNoticeJobs = async () => {
    await workQueue('notices.plan', {}, planNotices);
    await workQueue('notices.fetch-day', { localConcurrency: fetchConcurrency }, fetchNoticeDay);

    for (const { source } of sourceAdapters) {
        // keyed by source: one schedule each, and at most one plan per source queued or running
        await scheduleJob('notices.plan', planCron, { source }, { key: source, singletonKey: source });
        // plan now as well, rather than waiting up to an hour for the first run
        await sendJob('notices.plan', { source }, { singletonKey: source });
    }
};
