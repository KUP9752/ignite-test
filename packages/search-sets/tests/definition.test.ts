import { describe, expect, test } from 'bun:test';
import * as v from 'valibot';
import { searchSetKey } from '../src/definition';
import { parseSearchSetDefinition } from '../src/parse';

const hydrogen = () => ({
    name: 'Wasserstoff',
    signals: {
        terms: [{ match: 'Wasserstoff', weight: 3 }, { match: 'Elektrolyse', weight: 2 }],
        minScore: 3,
    },
    judge: {
        instructions: 'Tenders that produce, store, transport or use hydrogen.',
        questions: [
            { id: 'hydrogen', question: 'Does the contract cover producing, storing, transporting or using hydrogen?' },
            { id: 'fuel-only', question: 'Is it only a delivery of hydrogen as fuel?' },
        ],
        match: { allOf: ['hydrogen'], noneOf: ['fuel-only'] },
    },
});

type Hydrogen = ReturnType<typeof hydrogen>;

const parsed = (input: unknown) => {
    const result = parseSearchSetDefinition(input);
    if (!result.ok) throw new Error(`expected a definition, got ${JSON.stringify(result.issues)}`);
    return result.definition;
};

const issuesOf = (input: unknown) => {
    const result = parseSearchSetDefinition(input);
    if (result.ok) throw new Error('expected issues, got a definition');
    return result.issues;
};

describe('parseSearchSetDefinition', () => {
    test('fills in what a user leaves out', () => {
        const definition = parsed(hydrogen());

        expect(definition.description).toBe('');
        expect(definition.signals.terms[0]?.as).toBe('part');
        expect(definition.signals.cpv).toEqual([]);
        expect(definition.judge.model).toBe('claude-haiku-5-5');
        expect(definition.judge.match).toEqual({ allOf: ['hydrogen'], anyOf: [], noneOf: ['fuel-only'] });
    });

    test('lower-cases terms, joins their words with single spaces and composes umlauts', () => {
        const input = hydrogen();
        input.signals.terms = [{ match: '  Vorkommerzielle \n Auftragsvergabe ', weight: 3 }, { match: 'Brücke', weight: 1 }];

        expect(parsed(input).signals.terms.map(term => term.match)).toEqual(['vorkommerzielle auftragsvergabe', 'brücke']);
    });

    test('writes CPV codes as their eight digits', () => {
        const input = { ...hydrogen(), signals: { ...hydrogen().signals, cpv: [{ code: '09123000-7', weight: 2 }, { code: '733', weight: 1 }] } };

        expect(parsed(input).signals.cpv.map(entry => entry.code)).toEqual(['09123000', '73300000']);
    });

    test('a parsed definition parses to itself', () => {
        const definition = parsed(hydrogen());

        expect(parsed(definition)).toEqual(definition);
    });

    test.each<[string, (input: Hydrogen) => unknown, [path: string, message: string][]]>([
        [
            'a field it does not know',
            input => ({ ...input, signals: { ...input.signals, terms: [{ match: 'wasserstoff', mode: 'word', weight: 3 }] } }),
            [['signals.terms.0.mode', 'Unknown field "mode"']],
        ],
        [
            'a weight of 0',
            input => ({ ...input, signals: { ...input.signals, terms: [{ match: 'wasserstoff', weight: 3 }, { match: 'elektrolyse', weight: 0 }] } }),
            [['signals.terms.1.weight', 'A weight of 0']],
        ],
        [
            'a term given twice, in any case',
            input => ({ ...input, signals: { ...input.signals, terms: [...input.signals.terms, { match: 'WASSERSTOFF', weight: 1 }] } }),
            [['signals.terms', 'Terms given more than once: wasserstoff']],
        ],
        [
            'a CPV code that is not one',
            input => ({ ...input, signals: { ...input.signals, cpv: [{ code: '0912-7', weight: 1 }] } }),
            [['signals.cpv.0.code', 'Expected a CPV code']],
        ],
        [
            'a CPV code given twice, written two ways',
            input => ({ ...input, signals: { ...input.signals, cpv: [{ code: '73000000-2', weight: 1 }, { code: '73', weight: 1 }] } }),
            [['signals.cpv', 'CPV codes given more than once: 73000000']],
        ],
        [
            'a minScore no tender can reach',
            input => ({ ...input, signals: { ...input.signals, minScore: 6 } }),
            [['signals.minScore', 'No tender can reach 6: the positive weights add up to 5']],
        ],
        [
            'no questions',
            input => ({ ...input, judge: { ...input.judge, questions: [] } }),
            [['judge.questions', 'Ask at least one question'], ['judge.match', 'No question has the id: hydrogen, fuel-only']],
        ],
        [
            'a question id given twice',
            input => ({ ...input, judge: { ...input.judge, questions: [...input.judge.questions, { id: 'hydrogen', question: 'Again?' }] } }),
            [['judge.questions', 'Question ids given more than once: hydrogen']],
        ],
        [
            'a question id that is not a slug',
            input => ({ ...input, judge: { ...input.judge, questions: [...input.judge.questions, { id: 'Green Hydrogen', question: 'Green?' }] } }),
            [['judge.questions.2.id', 'Use lower-case letters']],
        ],
        [
            'a match rule naming no question',
            input => ({ ...input, judge: { ...input.judge, match: {} } }),
            [['judge.match', 'Name at least one question']],
        ],
        [
            'a match rule naming a question that does not exist',
            input => ({ ...input, judge: { ...input.judge, match: { allOf: ['hydrogen', 'hydrogn'] } } }),
            [['judge.match', 'No question has the id: hydrogn']],
        ],
        [
            'a question both wanted and ruled out',
            input => ({ ...input, judge: { ...input.judge, match: { anyOf: ['hydrogen'], noneOf: ['hydrogen'] } } }),
            [['judge.match', 'Questions both wanted and in noneOf: hydrogen']],
        ],
        [
            'a model that is not Claude',
            input => ({ ...input, judge: { ...input.judge, model: 'gpt-5' } }),
            [['judge.model', 'Expected a Claude model id']],
        ],
    ])('reports %s', (_, change, expected) => {
        const issues = issuesOf(change(hydrogen()));

        expect(issues.map(issue => issue.path)).toEqual(expected.map(([path]) => path));
        expected.forEach(([, message], index) => expect(issues[index]?.message).toContain(message));
    });

    test('a misspelt field is missing under its own name and unknown under the other', () => {
        const input = hydrogen();
        const misspelt = { ...input, signals: { ...input.signals, terms: [{ match: 'wasserstoff', weigth: 3 }] } };

        expect(issuesOf(misspelt)).toEqual([
            { path: 'signals.terms.0.weight', message: 'Missing field "weight"' },
            { path: 'signals.terms.0.weigth', message: 'Unknown field "weigth"' },
        ]);
    });

    test('a definition that is not an object', () => {
        expect(issuesOf('forschungszulage')).toEqual([{ path: '', message: 'Expected an object but received "forschungszulage"' }]);
    });

    test('reports every problem at once', () => {
        const input = hydrogen();
        const broken = { ...input, name: ' ', signals: { ...input.signals, minScore: -1 }, judge: { ...input.judge, match: { allOf: ['nope'] } } };

        expect(issuesOf(broken).map(issue => issue.path)).toEqual(['name', 'signals.minScore', 'judge.match']);
    });
});

describe('searchSetKey', () => {
    test.each(['forschungszulage', 'ki-und-daten', 'h2'])('%s is a key', key => {
        expect(v.is(searchSetKey, key)).toBe(true);
    });

    test.each(['Forschungszulage', 'ki--daten', '-ki', 'ki-', 'ki daten', ''])('"%s" is not a key', key => {
        expect(v.is(searchSetKey, key)).toBe(false);
    });
});
