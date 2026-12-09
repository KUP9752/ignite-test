import { and, db, documentBlob, eq } from '@ignite/db';
import { blobPath, extractText } from '@ignite/documents';
import { isEmpty, isNullish } from 'remeda';
import { insertJobs, sendJob, type GiveUpHandler, type JobHandler } from '../boss';
import { documentsDir, tikaUrl } from './store';

// the most files a plan run queues; while those wait, the next runs find the same files and queue nothing new
const batchSize = 100;

/** Queues text extraction for each stored file not read yet, one job per file content. */
export const queuePendingExtractions = async () => {
    const pending = await db
        .select({ sha256: documentBlob.sha256 })
        .from(documentBlob)
        .where(eq(documentBlob.extractStatus, 'pending'))
        .orderBy(documentBlob.createdAt, documentBlob.sha256)
        .limit(batchSize);

    if (!isEmpty(pending)) {
        await insertJobs('documents.extract', pending.map(({ sha256 }) => ({ data: { sha256 }, singletonKey: sha256 })));
    }
    console.info(`[documents.plan] ${pending.length} files to extract`);
};

/** Reads a stored file's text through Tika onto its blob. */
export const extractDocumentText: JobHandler<'documents.extract'> = async ({ data: { sha256 } }) => {
    const [blob] = await db
        .select({ extractStatus: documentBlob.extractStatus })
        .from(documentBlob)
        .where(eq(documentBlob.sha256, sha256));
    if (isNullish(blob) || blob.extractStatus !== 'pending') return;

    const started = performance.now();
    const result = await extractText(tikaUrl, Bun.file(blobPath(documentsDir, sha256)));
    const seconds = ((performance.now() - started) / 1000).toFixed(1);

    if (result.status === 'failed') {
        await db
            .update(documentBlob)
            .set({ extractStatus: 'failed', extractError: result.reason })
            .where(eq(documentBlob.sha256, sha256));
        console.warn(`[documents.extract] ${sha256.slice(0, 12)}: ${result.reason}`);
        return;
    }

    // Postgres text can't hold NUL, which Tika passes on from some binary formats
    const text = result.text.replaceAll('\u0000', '');
    await db
        .update(documentBlob)
        .set({ extractStatus: 'done', extractError: null, text, textSha256: new Bun.CryptoHasher('sha256').update(text).digest('hex') })
        .where(eq(documentBlob.sha256, sha256));
    console.info(`[documents.extract] ${sha256.slice(0, 12)}: ${text.length} characters in ${seconds}s`);
    // the tenders whose pages hold the file are evaluated again with its text
    await sendJob('evaluations.run', {}, { singletonKey: 'evaluations' });
};

/** A file whose extraction errored on every attempt is marked failed, so plan runs stop queueing it. */
export const giveUpExtraction: GiveUpHandler<'documents.extract'> = async ({ data: { sha256 } }, reason) => {
    await db
        .update(documentBlob)
        .set({ extractStatus: 'failed', extractError: reason })
        .where(and(eq(documentBlob.sha256, sha256), eq(documentBlob.extractStatus, 'pending')));
    console.warn(`[documents.extract] ${sha256.slice(0, 12)}: given up: ${reason}`);
};
