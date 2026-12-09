import { vValidator } from '@hono/valibot-validator';
import { db, eq, searchSet, sql, type SearchSet } from '@ignite/db';
import { type DefinitionIssue, parseSearchSetDefinition, readDefinitionFiles, searchSetKey } from '@ignite/search-sets';
import { Hono } from 'hono';
import * as v from 'valibot';

const issuesOf = (issues: v.BaseIssue<unknown>[]): DefinitionIssue[] =>
    issues.map(issue => ({ path: v.getDotPath(issue) ?? '', message: issue.message }));

const validate = <T extends v.GenericSchema, Target extends 'param' | 'json'>(target: Target, schema: T) =>
    vValidator(target, schema, (result, c) => {
        if (!result.success) return c.json({ issues: issuesOf(result.issues) }, 400);
    });

const keyParam = validate('param', v.object({ key: searchSetKey }));

const noSuchKey = (key: string) => ({ issues: [{ path: 'key', message: `No search set has the key ${key}` }] });

const toSearchSet = (row: SearchSet) => {
    // SEE: jsonb sorts keys by length; parsing again puts them back in the schema's order, as a user reads them
    const parsed = parseSearchSetDefinition(row.definition);
    return { key: row.key, definition: parsed.ok ? parsed.definition : row.definition, updatedAt: row.updatedAt.toISOString() };
};

// SEE: shipped definitions are only added when missing, so a set edited in the UI is never overwritten by its file
export const seedSearchSets = async () => {
    for (const { key, input } of await readDefinitionFiles()) {
        const parsed = parseSearchSetDefinition(input);
        if (!parsed.ok) throw new Error(`definitions/${key}.json: ${JSON.stringify(parsed.issues)}`);

        await db.insert(searchSet).values({ key, definition: parsed.definition }).onConflictDoNothing();
    }
};

export const searchSets = new Hono()
    .get('/', async c => {
        const rows = await db.select().from(searchSet).orderBy(searchSet.key);
        return c.json(
            rows.map(row => ({
                key: row.key,
                name: row.definition.name,
                description: row.definition.description,
                updatedAt: row.updatedAt.toISOString(),
            })),
        );
    })
    .get('/:key', keyParam, async c => {
        const { key } = c.req.valid('param');
        const [row] = await db.select().from(searchSet).where(eq(searchSet.key, key));
        if (!row) return c.json(noSuchKey(key), 404);

        return c.json(toSearchSet(row), 200);
    })
    .post('/', validate('json', v.object({ key: searchSetKey, definition: v.unknown() })), async c => {
        const { key, definition } = c.req.valid('json');
        const parsed = parseSearchSetDefinition(definition);
        if (!parsed.ok) return c.json({ issues: parsed.issues }, 422);

        const [row] = await db.insert(searchSet).values({ key, definition: parsed.definition }).onConflictDoNothing().returning();
        if (!row) return c.json({ issues: [{ path: 'key', message: `A search set with the key ${key} exists already` }] }, 409);

        return c.json(toSearchSet(row), 201);
    })
    .put('/:key', keyParam, validate('json', v.unknown()), async c => {
        const { key } = c.req.valid('param');
        const parsed = parseSearchSetDefinition(c.req.valid('json'));
        if (!parsed.ok) return c.json({ issues: parsed.issues }, 422);

        const [row] = await db
            .update(searchSet)
            .set({ definition: parsed.definition, updatedAt: sql`now()` })
            .where(eq(searchSet.key, key))
            .returning();
        if (!row) return c.json(noSuchKey(key), 404);

        return c.json(toSearchSet(row), 200);
    });
