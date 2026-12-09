import { intersection, isEmpty, sumBy, unique } from 'remeda';
import * as v from 'valibot';
import { normalizeCpvCode } from './cpv';

const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const slugMessage = 'Use lower-case letters and digits, joined by single hyphens';

/** A search set's key, as it appears in URLs: forschungszulage, ki-und-daten. */
export const searchSetKey = v.pipe(v.string(), v.regex(slug, slugMessage), v.maxLength(64));

// valibot's own messages read "Invalid key: Expected never", which says nothing to someone editing a set;
// only a key issue (unknown or missing) has a path when its message is made
const strict = <const TEntries extends v.ObjectEntries>(entries: TEntries) =>
    v.strictObject(entries, issue => {
        if (issue.expected === 'never') return `Unknown field "${String(issue.input)}"`;
        if (issue.path) return `Missing field ${issue.expected}`;
        return `Expected an object but received ${issue.received}`;
    });

const text = (maxLength: number) => v.pipe(v.string(), v.trim(), v.minLength(1, 'Required'), v.maxLength(maxLength));

const repeated = (values: string[]) => unique(values.filter((value, index) => values.indexOf(value) !== index));

const weight = v.pipe(v.number(), v.finite(), v.notValue(0, 'A weight of 0 changes nothing: leave the signal out'));

/**
 * How a term finds words in a tender's text, case aside.
 * word: whole words only, "ki" finds "KI" but not "Kita".
 * prefix: words that start with it, "prototyp" finds "Prototypen".
 * part: anywhere inside a word, "forschung" finds "Auftragsforschung".
 */
export const termModes = ['word', 'prefix', 'part'] as const;

export type TermMode = (typeof termModes)[number];

const term = strict({
    match: v.pipe(
        v.string(),
        v.normalize('NFC'),
        v.trim(),
        v.toLowerCase(),
        v.transform(match => match.replace(/\s+/g, ' ')),
        v.minLength(2, 'A term needs at least 2 characters'),
        v.maxLength(100),
    ),
    // SEE: part by default, as German packs words into compounds; the judge weeds out what that lets through
    as: v.optional(v.picklist(termModes), 'part'),
    weight,
});

const cpvCode = strict({
    code: v.pipe(
        v.string(),
        v.trim(),
        v.regex(/^(\d{8}-\d|\d{2,8})$/, 'Expected a CPV code such as 73000000 or 73000000-2'),
        v.transform(normalizeCpvCode),
    ),
    weight,
});

// SEE: each term and code counts once per tender, so the best score a tender can reach is the sum of the positive weights
const bestScore = ({ terms, cpv }: { terms: { weight: number }[]; cpv: { weight: number }[] }) =>
    sumBy([...terms, ...cpv], signal => Math.max(signal.weight, 0));

const signals = v.pipe(
    strict({
        terms: v.optional(v.pipe(v.array(term), v.maxLength(200)), () => []),
        cpv: v.optional(v.pipe(v.array(cpvCode), v.maxLength(100)), () => []),
        minScore: v.pipe(v.number(), v.finite(), v.minValue(0)),
    }),
    v.forward(
        v.partialCheck(
            [['terms']],
            ({ terms }) => isEmpty(repeated(terms.map(term => term.match))),
            ({ input }) => `Terms given more than once: ${repeated(input.terms.map(term => term.match)).join(', ')}`,
        ),
        ['terms'],
    ),
    v.forward(
        v.partialCheck(
            [['cpv']],
            ({ cpv }) => isEmpty(repeated(cpv.map(entry => entry.code))),
            ({ input }) => `CPV codes given more than once: ${repeated(input.cpv.map(entry => entry.code)).join(', ')}`,
        ),
        ['cpv'],
    ),
    v.forward(
        v.partialCheck(
            [['terms'], ['cpv'], ['minScore']],
            input => bestScore(input) >= input.minScore,
            ({ input }) => `No tender can reach ${input.minScore}: the positive weights add up to ${bestScore(input)}`,
        ),
        ['minScore'],
    ),
);

const questionId = v.pipe(v.string(), v.regex(slug, slugMessage), v.maxLength(40));

const question = strict({
    id: questionId,
    question: text(500),
});

const questionIds = v.optional(v.array(questionId), () => []);

/** A tender matches when the judge answers yes to every allOf question, to at least one anyOf question, and to no noneOf question. */
const matchRule = strict({ allOf: questionIds, anyOf: questionIds, noneOf: questionIds });

type MatchRule = v.InferOutput<typeof matchRule>;

const ruleIds = ({ allOf, anyOf, noneOf }: MatchRule) => [...allOf, ...anyOf, ...noneOf];

const unknownIds = ({ questions, match }: { questions: { id: string }[]; match: MatchRule }) => {
    const known = new Set(questions.map(entry => entry.id));
    return unique(ruleIds(match).filter(id => !known.has(id)));
};

const wantedAndRuledOut = ({ allOf, anyOf, noneOf }: MatchRule) => intersection([...allOf, ...anyOf], noneOf);

const judge = v.pipe(
    strict({
        // SEE: the default model is written into the parsed definition, so changing it later doesn't change published sets
        model: v.optional(
            v.pipe(v.string(), v.regex(/^claude-[a-z0-9-]+$/, 'Expected a Claude model id such as claude-opus-5-5')),
            'claude-opus-5-5',
        ),
        instructions: text(4000),
        // SEE: at most 12 questions, so each keeps the judge's attention and a judgement stays cheap
        questions: v.pipe(v.array(question), v.minLength(1, 'Ask at least one question'), v.maxLength(12)),
        match: matchRule,
    }),
    v.forward(
        v.partialCheck(
            [['questions']],
            ({ questions }) => isEmpty(repeated(questions.map(entry => entry.id))),
            ({ input }) => `Question ids given more than once: ${repeated(input.questions.map(entry => entry.id)).join(', ')}`,
        ),
        ['questions'],
    ),
    v.forward(
        v.partialCheck([['match']], ({ match }) => !isEmpty(ruleIds(match)), 'Name at least one question in allOf, anyOf or noneOf'),
        ['match'],
    ),
    v.forward(
        v.partialCheck(
            [['questions'], ['match']],
            input => isEmpty(unknownIds(input)),
            ({ input }) => `No question has the id: ${unknownIds(input).join(', ')}`,
        ),
        ['match'],
    ),
    v.forward(
        v.partialCheck(
            [['match']],
            ({ match }) => isEmpty(wantedAndRuledOut(match)),
            ({ input }) => `Questions both wanted and in noneOf: ${wantedAndRuledOut(input.match).join(', ')}`,
        ),
        ['match'],
    ),
);

/**
 * What a search set looks for. Signals pick the tenders worth a closer look by their words and CPV codes;
 * the judge answers the set's questions about those, and the match rule turns the answers into a result.
 */
export const searchSetDefinition = strict({
    name: text(100),
    description: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(1000)), ''),
    signals,
    judge,
});

export type SearchSetDefinition = v.InferOutput<typeof searchSetDefinition>;

/** A definition as a user writes it, before defaults and normalisation. */
export type SearchSetDefinitionInput = v.InferInput<typeof searchSetDefinition>;
