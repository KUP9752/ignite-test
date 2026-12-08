import { db } from '@ignite/db';
import {
    PgBoss,
    fromBunSql,
    type InsertOptions,
    type Job,
    type JobInsert,
    type ScheduleOptions,
    type SendOptions,
    type WorkOptions,
} from 'pg-boss';
import { queues, type QueueData, type QueueName } from './queues';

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

// The helpers below tie a queue's name to the data its jobs carry, so a send or a worker can't mix them up.

export const sendJob = <Q extends QueueName>(name: Q, data: QueueData[Q], options?: SendOptions) =>
    boss.send(name, data, options);

export const insertJobs = <Q extends QueueName>(name: Q, jobs: JobInsert<QueueData[Q]>[], options?: InsertOptions) =>
    boss.insert(name, jobs, options);

export const scheduleJob = <Q extends QueueName>(name: Q, cron: string, data: QueueData[Q], options?: ScheduleOptions) =>
    boss.schedule(name, cron, data, options);

export type JobHandler<Q extends QueueName> = (job: Job<QueueData[Q]>) => Promise<void>;

// transactional and perJobResults change the handler's shape; neither is used here
export type QueueWorkOptions = Omit<WorkOptions, 'transactional' | 'perJobResults'>;

/** Works a queue job by job. With a batchSize over 1, a job that throws fails its whole batch. */
export const workQueue = <Q extends QueueName>(name: Q, options: QueueWorkOptions, handle: JobHandler<Q>) =>
    boss.work<QueueData[Q]>(name, options, async jobs => {
        for (const job of jobs) await handle(job);
    });
