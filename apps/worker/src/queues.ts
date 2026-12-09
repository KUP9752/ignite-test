import type { Queue } from 'pg-boss';
import * as v from 'valibot';

// pg-boss stores job data with JSON.stringify, so a value goes in as its JSON (a PlainDate as its
// ISO text, through toJSON) and comes back as plain JSON: each queue's schema turns it back into
// the types its handlers work with

/** A calendar day: ISO text in the stored JSON, a Temporal.PlainDate in a handler. */
const plainDay = v.pipe(v.string(), v.isoDate(), v.transform(text => Temporal.PlainDate.from(text)));

const planNotices = v.object({ source: v.string() });
const fetchNoticeDay = v.object({ source: v.string(), day: plainDay });
const planDocuments = v.object({});
const checkDocuments = v.object({ documentLinkId: v.pipe(v.string(), v.uuid()) });
const extractDocument = v.object({ sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)) });
const assignTenders = v.object({});
const assignCompanies = v.object({});
const runEvaluations = v.object({});

const schemas = {
    'notices.plan': planNotices,
    'notices.fetch-day': fetchNoticeDay,
    'notices.fetch-day.failed': fetchNoticeDay,
    'documents.plan': planDocuments,
    'documents.check': checkDocuments,
    'documents.check.failed': checkDocuments,
    'documents.extract': extractDocument,
    'documents.extract.failed': extractDocument,
    'tenders.assign': assignTenders,
    'companies.assign': assignCompanies,
    'evaluations.run': runEvaluations,
};

/** What the jobs on each queue carry, as a sender passes it and a handler receives it. */
export type QueueData = { [Q in keyof typeof schemas]: v.InferOutput<(typeof schemas)[Q]> };

export type QueueName = keyof QueueData;

// the same schemas, typed per queue so a lookup by a generic queue name still knows its output
const queueSchemas: { [Q in QueueName]: v.GenericSchema<unknown, QueueData[Q]> } = schemas;

/** Reads a job's data back from its stored JSON; throws when it doesn't fit the queue's schema. */
export const readJobData = <Q extends QueueName>(name: Q, data: unknown): QueueData[Q] => {
    const schema: v.GenericSchema<unknown, QueueData[Q]> = queueSchemas[name];
    return v.parse(schema, data);
};

type QueueDefinition = Queue & { name: QueueName; deadLetter?: QueueName };

const minutes = (seconds: number) => seconds * 60;
const days = (seconds: number) => seconds * 86_400;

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
    {
        name: 'documents.check.failed',
        retentionSeconds: days(90),
    },
    {
        // one tender page, keyed by its documentLink id: lists its files and stores new and changed ones
        name: 'documents.check',
        policy: 'exclusive',
        // a page that can't be read is tried again through its nextCheckAt; these retries are for the worker's own errors
        retryLimit: 3,
        retryDelay: 60,
        retryBackoff: true,
        // a page can hold hundreds of MB
        expireInSeconds: minutes(30),
        deadLetter: 'documents.check.failed',
    },
    {
        name: 'documents.extract.failed',
        retentionSeconds: days(90),
    },
    {
        // one stored file, keyed by its sha256: its text read through Tika
        name: 'documents.extract',
        policy: 'exclusive',
        // Tika being down or out of memory; a file it can't read is marked failed rather than retried
        retryLimit: 3,
        retryDelay: 60,
        retryBackoff: true,
        // a long scanned PDF goes through OCR page by page
        expireInSeconds: minutes(15),
        deadLetter: 'documents.extract.failed',
    },
    {
        // queues the checks of the pages that are due and the extraction of new files; at most one queued or running
        name: 'documents.plan',
        policy: 'exclusive',
        expireInSeconds: minutes(5),
    },
    {
        // reads the stored notices still to read and puts each into its tender; one runs at a time,
        // and one more waits, so a day fetched while it runs is read straight after
        name: 'tenders.assign',
        policy: 'stately',
        retryLimit: 3,
        retryDelay: 60,
        // a run takes batches for 4 minutes, then queues the next
        expireInSeconds: minutes(10),
    },
    {
        // matches the buyers and winners of notices read since to organisations; one runs at a time, one more waits
        name: 'companies.assign',
        policy: 'stately',
        retryLimit: 3,
        retryDelay: 60,
        expireInSeconds: minutes(10),
    },
    {
        // evaluates tenders against the search sets where the tender, its documents or the set changed;
        // one runs at a time, one more waits
        name: 'evaluations.run',
        policy: 'stately',
        retryLimit: 3,
        retryDelay: 60,
        // a run starts tenders for 4 minutes, then queues the next; the last judge calls can take a minute
        expireInSeconds: minutes(10),
    },
];
