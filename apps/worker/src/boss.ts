import { db } from '@ignite/db';
import {
    PgBoss,
    fromBunSql,
    type InsertOptions,
    type JobInsert,
    type JobWithMetadata,
    type ScheduleOptions,
    type SendOptions,
    type WorkOptions,
} from 'pg-boss';
import { queues, readJobData, type QueueData, type QueueName } from './queues';

// shares @ignite/db's Bun SQL pool; pg-boss keeps its own tables in the pgboss schema
export const boss = new PgBoss({ db: fromBunSql(db.$client) });

// without an error listener, pg-boss's EventEmitter throws and takes the process down
boss.on('error', error => console.error('[pg-boss]', error));
boss.on('warning', warning => console.warn('[pg-boss]', warning));

/** Installs or migrates the pgboss schema, then creates the queues and brings their options up to date. */
export const startBoss = async () => {
    await boss.start();

    for (const { name, policy, partition, ...options } of queues) {
        await boss.createQueue(name, { policy, partition, ...options });
        // createQueue leaves an existing queue as it was, so options changed since are applied here;
        // policy and partition are fixed once the queue exists
        await boss.updateQueue(name, options);
    }
};

// docker gives a container 10s after SIGTERM: stop taking jobs and let running ones finish within 8s
export const stopBoss = () => boss.stop({ graceful: true, timeout: 8_000 });

// helpers to tie queue names to jobs' data
export const sendJob = <Q extends QueueName>(name: Q, data: QueueData[Q], options?: SendOptions) =>
    boss.send(name, data, options);

export const insertJobs = <Q extends QueueName>(name: Q, jobs: JobInsert<QueueData[Q]>[], options?: InsertOptions) =>
    boss.insert(name, jobs, options);

export const scheduleJob = <Q extends QueueName>(name: Q, cron: string, data: QueueData[Q], options?: ScheduleOptions) =>
    boss.schedule(name, cron, data, options);

export type QueueJob<Q extends QueueName> = JobWithMetadata<QueueData[Q]>;

export type JobHandler<Q extends QueueName> = (job: QueueJob<Q>) => Promise<void>;

/** Marks what a job stood for as failed, so it isn't planned again once the job has run out of attempts. */
export type GiveUpHandler<Q extends QueueName> = (job: QueueJob<Q>, reason: string) => Promise<void>;

// transactional and perJobResults change the handler's shape; neither is used here. includeMetadata is always on
export type QueueWorkOptions = Omit<WorkOptions, 'transactional' | 'perJobResults' | 'includeMetadata'>;

/**
 * Works a queue job by job, reading each job's data back through the queue's schema first.
 * Data that doesn't fit fails the job. With a batchSize over 1, a job that throws fails its whole batch.
 * A job that throws on its last attempt goes to `giveUp` before pg-boss moves it to the dead letter queue.
 */
export const workQueue = <Q extends QueueName>(
    name: Q,
    options: QueueWorkOptions,
    handle: JobHandler<Q>,
    giveUp?: GiveUpHandler<Q>,
) =>
    boss.work<unknown, void, QueueWorkOptions & { includeMetadata: true }>(name, { ...options, includeMetadata: true }, async jobs => {
        for (const job of jobs) {
            const queueJob = { ...job, data: readJobData(name, job.data) };
            try {
                await handle(queueJob);
            } catch (error) {
                // pg-boss retries a job while its retryCount is under its retryLimit
                if (job.retryCount >= job.retryLimit) {
                    await giveUp?.(queueJob, error instanceof Error ? error.message : String(error));
                }
                throw error;
            }
        }
    });
