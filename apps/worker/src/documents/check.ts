import {
    db,
    documentBlob,
    documentFile,
    documentLink,
    documentVersion,
    eq,
    inArray,
    noticeDocumentLink,
    rawNotice,
    sql,
    type DocumentLink,
} from '@ignite/db';
import { manifestHash, platformFetcher, storeBlob, type PageListing } from '@ignite/documents';
import { sourceAdapter } from '@ignite/sources';
import { isEmpty, isNullish } from 'remeda';
import type { GiveUpHandler, JobHandler } from '../boss';
import { changedFiles, filesToDownload, removedFiles, type DownloadedFile } from './files';
import { afterError, notFoundLimit, pageClosesAt, recheckAt, retryAt, type PageNotice } from './schedule';
import { documentsDir } from './store';

type LinkUpdate = Partial<typeof documentLink.$inferInsert>;

/** The page's notices, with the deadline their source reads from each. */
const pageNotices = async (documentLinkId: string): Promise<PageNotice[]> => {
    const rows = await db
        .select({ source: rawNotice.source, publishedOn: rawNotice.publishedOn, payload: rawNotice.payload })
        .from(noticeDocumentLink)
        .innerJoin(rawNotice, eq(rawNotice.id, noticeDocumentLink.rawNoticeId))
        .where(eq(noticeDocumentLink.documentLinkId, documentLinkId));

    return rows.map(({ source, publishedOn, payload }) => ({
        publishedOn,
        deadline: sourceAdapter(source).noticeDocuments?.(payload).deadline,
    }));
};

/** Stores new and changed files, marks the ones gone, and moves the page on to `next`, in one transaction. */
const syncFiles = async (
    link: DocumentLink,
    listing: Extract<PageListing, { status: 'ok' }>,
    now: Date,
    next: Pick<LinkUpdate, 'status' | 'nextCheckAt'>,
) => {
    const manifest = manifestHash(listing.files);
    const done: LinkUpdate = { ...next, failCount: 0, lastError: null, lastCheckedAt: now };

    if (manifest === link.manifestHash) {
        await db.update(documentLink).set(done).where(eq(documentLink.id, link.id));
        return { files: listing.files.length, downloaded: 0, changed: 0, removed: 0 };
    }

    const stored = await db
        .select({
            id: documentFile.id,
            path: documentFile.path,
            remoteVersion: documentFile.remoteVersion,
            currentSha256: documentFile.currentSha256,
            removedAt: documentFile.removedAt,
        })
        .from(documentFile)
        .where(eq(documentFile.documentLinkId, link.id));

    const downloaded: DownloadedFile[] = [];
    for (const file of filesToDownload(listing.files, stored)) {
        const blob = await storeBlob(documentsDir, await listing.download(file));
        await db.insert(documentBlob).values(blob).onConflictDoNothing();
        downloaded.push({ ...file, sha256: blob.sha256 });
    }

    const changed = changedFiles(downloaded, stored);
    const removed = removedFiles(listing.files, stored);

    await db.transaction(async tx => {
        if (!isEmpty(downloaded)) {
            const rows = await tx
                .insert(documentFile)
                .values(downloaded.map(file => ({
                    documentLinkId: link.id,
                    path: file.path,
                    remoteVersion: file.version ?? null,
                    currentSha256: file.sha256,
                })))
                .onConflictDoUpdate({
                    target: [documentFile.documentLinkId, documentFile.path],
                    set: {
                        remoteVersion: sql`excluded."remoteVersion"`,
                        currentSha256: sql`excluded."currentSha256"`,
                        removedAt: null,
                    },
                })
                .returning({ id: documentFile.id, path: documentFile.path });
            const fileIds = new Map(rows.map(row => [row.path, row.id]));

            if (!isEmpty(changed)) {
                await tx.insert(documentVersion).values(changed.map(file => {
                    const documentFileId = fileIds.get(file.path);
                    if (isNullish(documentFileId)) throw new Error(`No stored file for ${file.path}`);
                    return { documentFileId, sha256: file.sha256, seenAt: now };
                }));
            }
        }

        if (!isEmpty(removed)) {
            await tx.update(documentFile).set({ removedAt: now }).where(inArray(documentFile.id, removed.map(({ id }) => id)));
        }

        const anyChange = !isEmpty(changed) || !isEmpty(removed);
        await tx
            .update(documentLink)
            .set({ ...done, manifestHash: manifest, ...(anyChange ? { lastChangedAt: now } : {}) })
            .where(eq(documentLink.id, link.id));
    });

    return { files: listing.files.length, downloaded: downloaded.length, changed: changed.length, removed: removed.length };
};

/**
 * Lists a tender page's files through its platform's fetcher and stores the new and changed ones.
 * A page read after its deadline is closed: its documents won't change again. A page that can't be
 * read gets its next check set back; only the worker's own errors fail the job.
 */
export const checkDocumentPage: JobHandler<'documents.check'> = async ({ data: { documentLinkId } }) => {
    const [link] = await db.select().from(documentLink).where(eq(documentLink.id, documentLinkId));
    if (isNullish(link)) return;

    const fetcher = platformFetcher(link.platform);
    if (isNullish(fetcher)) throw new Error(`No fetcher for platform '${link.platform}'`);

    const name = `[documents.check] ${link.platform} ${link.host} ${link.tenderKey}`;
    const now = new Date();
    const update = (set: LinkUpdate) =>
        db.update(documentLink).set({ lastCheckedAt: now, ...set }).where(eq(documentLink.id, link.id));

    let listing: PageListing;
    try {
        listing = await fetcher.open(link);
        if (listing.status === 'ok') {
            const closesAt = pageClosesAt(await pageNotices(link.id));
            const closed = !isNullish(closesAt) && closesAt <= now;
            const result = await syncFiles(
                link,
                listing,
                now,
                closed ? { status: 'closed', nextCheckAt: null } : { status: 'ok', nextCheckAt: recheckAt(now) },
            );
            console.info(
                `${name}: ${result.files} files, ${result.downloaded} downloaded, ${result.changed} new content, ${result.removed} removed${closed ? ', closed' : ''}`,
            );
            return;
        }
    } catch (error) {
        const failCount = link.failCount + 1;
        const lastError = error instanceof Error ? error.message : String(error);
        const next = afterError(now, failCount);
        await update({ ...next, failCount, lastError });
        console.warn(`${name}: failed ${failCount} times in a row${next.status === 'failed' ? ', given up' : ''}: ${lastError}`);
        return;
    }

    if (listing.status === 'restricted') {
        await update({ status: 'restricted', failCount: 0, lastError: null, nextCheckAt: null });
    } else {
        const failCount = link.failCount + 1;
        await update({
            status: 'not_found',
            failCount,
            lastError: null,
            nextCheckAt: failCount >= notFoundLimit ? null : retryAt(now, failCount),
        });
    }
    console.info(`${name}: ${listing.status}`);
};

/** A page whose check job errored on every attempt is marked failed, so plan runs stop queueing it. */
export const giveUpCheck: GiveUpHandler<'documents.check'> = async ({ data: { documentLinkId } }, reason) => {
    await db
        .update(documentLink)
        .set({ status: 'failed', lastError: reason, nextCheckAt: null })
        .where(eq(documentLink.id, documentLinkId));
    console.warn(`[documents.check] ${documentLinkId}: given up: ${reason}`);
};
