import type { SearchSetDefinition } from './definition';

type MatchRule = SearchSetDefinition['judge']['match'];

/** Yes or no to each of a set's questions, by question id. */
export type Answers = Record<string, boolean>;

/** Whether the judge's answers make a match: yes to every allOf, to at least one anyOf when there are any, and to no noneOf. */
export const matchesRule = ({ allOf, anyOf, noneOf }: MatchRule, answers: Answers) =>
    allOf.every(id => answers[id] === true)
    && (anyOf.length === 0 || anyOf.some(id => answers[id] === true))
    && !noneOf.some(id => answers[id] === true);
