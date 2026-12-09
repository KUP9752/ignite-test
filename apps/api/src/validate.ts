import { vValidator } from '@hono/valibot-validator';
import * as v from 'valibot';

export const issuesOf = (issues: readonly v.BaseIssue<unknown>[]) =>
    ({ issues: issues.map(issue => ({ path: v.getDotPath(issue) ?? '', message: issue.message })) });

/** Validates a part of the request, answering 400 with every issue as { path, message } when it doesn't fit. */
export const validate = <T extends v.GenericSchema, Target extends 'param' | 'query' | 'json'>(target: Target, schema: T) =>
    vValidator(target, schema, (result, c) => {
        if (!result.success) return c.json(issuesOf(result.issues), 400);
    });

export const uuidParam = validate('param', v.object({ id: v.pipe(v.string(), v.uuid()) }));
