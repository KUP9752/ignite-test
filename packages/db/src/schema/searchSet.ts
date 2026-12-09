import type { SearchSetDefinition } from '@ignite/search-sets';
import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { jsonbObject } from './columns';

// SEE: definition is stored as parseSearchSetDefinition returns it, so readers trust it without parsing again
export const searchSet = pgTable('searchSet', {
    key: text().primaryKey(),
    definition: jsonbObject<SearchSetDefinition>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type SearchSet = typeof searchSet.$inferSelect;
