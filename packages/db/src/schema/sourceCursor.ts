import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { plainDate } from "./columns";

// the latest day loaded per source; the daily sync carries on from the day after
export const sourceCursor = pgTable('sourceCursor', {
    source: text().primaryKey(),
    lastLoadedOn: plainDate().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})

export type SourceCursor = typeof sourceCursor.$inferSelect;
