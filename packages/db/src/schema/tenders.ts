// the types alone: the package's index brings TED's fetch client, which needs the DOM types
import type { NormalizedNotice } from '@ignite/sources/adapter';
import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { jsonbObject } from './columns';
import { rawNotice } from './rawNotice';

/** One procurement procedure, however many notices and sources tell of it. */
export const tender = pgTable('tender', {
    id: uuid().primaryKey().defaultRandom(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/**
 * What makes notices one tender: two notices that share a key share a tender. Keys are a procedure
 * identifier, a notice identifier, a tender's page on a platform, or a stored notice of its own.
 */
export const tenderKey = pgTable('tenderKey', {
    key: text().primaryKey(),
    tenderId: uuid().notNull().references(() => tender.id, { onDelete: 'cascade' }),
}, t => [
    index('IX_tenderKey_tenderId').on(t.tenderId),
]);

/** A stored notice as its source's normalize read it, and the tender it belongs to. */
export const tenderNotice = pgTable('tenderNotice', {
    rawNoticeId: uuid().primaryKey().references(() => rawNotice.id, { onDelete: 'cascade' }),
    // not cascaded: a merge moves a tender's notices before deleting it
    tenderId: uuid().notNull().references(() => tender.id),
    notice: jsonbObject<NormalizedNotice>().notNull(),
    // the normalizeVersion it was read with; a lower one is read again
    version: integer().notNull(),
    normalizedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // the partiesVersion its buyers and winners were matched to organisations with; null until they are
    partiesVersion: integer(),
}, t => [
    index('IX_tenderNotice_tenderId').on(t.tenderId),
]);

export type Tender = typeof tender.$inferSelect;
export type TenderKey = typeof tenderKey.$inferSelect;
export type TenderNotice = typeof tenderNotice.$inferSelect;
