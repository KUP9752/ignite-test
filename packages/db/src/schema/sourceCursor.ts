import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { plainDate } from "./columns";

// per source, the latest day the hourly plan has queued for the last time; each plan queues the days
// after it through today. A queued day is loaded, still waiting in the queue, or in the dead letter queue.
export const sourceCursor = pgTable('sourceCursor', {
    source: text().primaryKey(),
    lastLoadedOn: plainDate().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})

export type SourceCursor = typeof sourceCursor.$inferSelect;
