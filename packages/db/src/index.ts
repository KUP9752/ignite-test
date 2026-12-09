import { drizzle } from 'drizzle-orm/bun-sql';
import * as schema from './schema';

// casing must match drizzle.config.ts
export const db = drizzle({ connection: process.env.DATABASE_URL!, schema, casing: 'camelCase' });

export * from './schema';
// re-exported so every package builds queries with the same drizzle-orm copy
export { and, eq, gt, inArray, isNull, lt, notInArray, or, sql } from 'drizzle-orm';
