import { sql } from 'drizzle-orm';
import {
    bigint,
    boolean,
    index,
    integer,
    pgTable,
    primaryKey,
    text,
    timestamp,
    uniqueIndex,
    uuid,
} from 'drizzle-orm/pg-core';
import { rawNotice } from './rawNotice';

export type DocumentLinkStatus = 'pending' | 'ok' | 'restricted' | 'not_found' | 'unsupported' | 'failing' | 'failed' | 'closed';

export type DocumentExtractStatus = 'pending' | 'done' | 'failed';

/** A tender's page on a procurement platform. Every notice of the tender, from any source, shares it. */
export const documentLink = pgTable('documentLink', {
    id: uuid().primaryKey().defaultRandom(),
    platform: text().notNull(),
    host: text().notNull(),
    // the whole URL on the generic platform
    tenderKey: text().notNull(),
    url: text().notNull(),
    status: text().$type<DocumentLinkStatus>().notNull().default('pending'),
    manifestHash: text(),
    // null when no check is planned
    nextCheckAt: timestamp({ withTimezone: true }).defaultNow(),
    lastCheckedAt: timestamp({ withTimezone: true }),
    lastChangedAt: timestamp({ withTimezone: true }),
    failCount: integer().notNull().default(0),
    lastError: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, t => [
    uniqueIndex('IX_documentLink_platform_host_tenderKey_uq').on(t.platform, t.host, t.tenderKey),
    // makes which pages are due a faster check
    index('IX_documentLink_nextCheckAt').on(t.nextCheckAt).where(sql`"nextCheckAt" is not null`),
]);

export const noticeDocumentLink = pgTable('noticeDocumentLink', {
    rawNoticeId: uuid().notNull().references(() => rawNotice.id, { onDelete: 'cascade' }),
    documentLinkId: uuid().notNull().references(() => documentLink.id, { onDelete: 'cascade' }),
    publishedUrl: text().notNull(),
    restricted: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, t => [
    primaryKey({ columns: [t.rawNoticeId, t.documentLinkId] }),
    index('IX_noticeDocumentLink_documentLinkId').on(t.documentLinkId),
]);

/** File bytes, stored once in DOCUMENTS_DIR under their sha256. */
export const documentBlob = pgTable('documentBlob', {
    sha256: text().primaryKey(),
    size: bigint({ mode: 'number' }).notNull(),
    mimeType: text(),
    extractStatus: text().$type<DocumentExtractStatus>().notNull().default('pending'),
    // why Tika couldn't read it, when it failed
    extractError: text(),
    text: text(),
    // a re-exported PDF gets new bytes but keeps its text, and needs no new evaluation
    textSha256: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export const documentFile = pgTable('documentFile', {
    id: uuid().primaryKey().defaultRandom(),
    documentLinkId: uuid().notNull().references(() => documentLink.id, { onDelete: 'cascade' }),
    // a ZIP entry as "<zip path>/<entry path>"
    path: text().notNull(),
    // what the platform shows of the file (a date, a size), so a check downloads it again only when that changes
    remoteVersion: text(),
    currentSha256: text().references(() => documentBlob.sha256),
    removedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, t => [
    uniqueIndex('IX_documentFile_documentLinkId_path_uq').on(t.documentLinkId, t.path),
]);

/** Never updated: evidence points at a version, so it stays true after the file changes. */
export const documentVersion = pgTable('documentVersion', {
    id: uuid().primaryKey().defaultRandom(),
    documentFileId: uuid().notNull().references(() => documentFile.id, { onDelete: 'cascade' }),
    sha256: text().notNull().references(() => documentBlob.sha256),
    seenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, t => [
    index('IX_documentVersion_documentFileId_seenAt').on(t.documentFileId, t.seenAt),
]);

export type DocumentLink = typeof documentLink.$inferSelect;
export type NoticeDocumentLink = typeof noticeDocumentLink.$inferSelect;
export type DocumentBlob = typeof documentBlob.$inferSelect;
export type DocumentFile = typeof documentFile.$inferSelect;
export type DocumentVersion = typeof documentVersion.$inferSelect;
