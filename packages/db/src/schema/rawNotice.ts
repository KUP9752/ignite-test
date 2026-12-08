import { pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { jsonbObject, plainDate } from "./columns";

export const rawNotice = pgTable('rawNotice', {
    id: uuid().primaryKey().defaultRandom(),
    source: text().notNull(),
    externalId: text().notNull(),
    publishedOn: plainDate().notNull(),
    payload: jsonbObject<Record<string, unknown>>().notNull(),
    fetchedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, t => [
    uniqueIndex('IX_rawNotice_source_externalId_uq').on(t.source, t.externalId)]
)

export type RawNotice = typeof rawNotice.$inferSelect;
export type NewRawNotice = typeof rawNotice.$inferInsert;
