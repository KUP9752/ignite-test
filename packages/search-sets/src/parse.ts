import * as v from 'valibot';
import { searchSetDefinition, type SearchSetDefinition } from './definition';

export type DefinitionIssue = {
    /** Where in the definition, as a dot path: judge.questions.2.id */
    path: string;
    message: string;
};

export type ParsedDefinition =
    | { ok: true; definition: SearchSetDefinition }
    | { ok: false; issues: DefinitionIssue[] };

/**
 * Reads a definition as a user wrote it into its normalised form, or lists every problem with it at once.
 * A normalised definition reads back unchanged, so it can be stored and parsed again.
 */
export const parseSearchSetDefinition = (input: unknown): ParsedDefinition => {
    const result = v.safeParse(searchSetDefinition, input);
    
    if (result.success) return {ok: true, definition: result.output };

    return {
        ok: false,
        issues: result.issues.map(issue => ({ path: v.getDotPath(issue) ?? '', message: issue.message })),
    };
};
