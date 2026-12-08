import type { Queue } from 'pg-boss';

/** A calendar day as ISO text, e.g. 2024-01-05. Job data is stored as JSON, so days travel as strings. */
export type IsoDay = string;

export type PlanNotices = { source: string };
export type FetchNoticeDay = { source: string; day: IsoDay };

/** What the jobs on each queue carry. */
export type QueueData = {
    'notices.plan': PlanNotices;
    'notices.fetch-day': FetchNoticeDay;
    'notices.fetch-day.failed': FetchNoticeDay;
};

export type QueueName = keyof QueueData;

type QueueDefinition = Queue & { name: QueueName; deadLetter?: QueueName };

const minutes = (count: number) => count * 60;
const days = (count: number) => count * 86_400;

/**
 * Every queue the worker uses, created at start-up in this order:
 * a queue can only name a dead letter queue that already exists.
 */
export const queues: readonly QueueDefinition[] = [
    {
        // fetch-day jobs that ran out of retries, kept for a look and a redrive
        name: 'notices.fetch-day.failed',
        retentionSeconds: days(90),
    },
    {
        // one day of one source, fetched and upserted into rawNotice
        name: 'notices.fetch-day',
        // one job per day queued or running at a time, keyed `source:day`
        policy: 'exclusive',
        retryLimit: 5,
        retryDelay: 30,
        retryBackoff: true,
        retryDelayMax: minutes(15),
        expireInSeconds: minutes(10),
        deadLetter: 'notices.fetch-day.failed',
    },
    {
        // per source, keyed by source: queues the days to fetch and moves the cursor
        name: 'notices.plan',
        policy: 'exclusive',
        expireInSeconds: minutes(5),
    },
];
