import { describe, expect, test } from 'bun:test';
import { readDefinitionFiles } from '../src/files';
import { matchesRule } from '../src/match';
import { chunkText, tenderPassages, type NoticeText } from '../src/passages';
import { parseSearchSetDefinition } from '../src/parse';
import { judgePassages, scoreSignals, snippetAround, termPattern } from '../src/signals';

const definitions = await readDefinitionFiles();
const parsed = parseSearchSetDefinition(definitions.find(file => file.key === 'forschungszulage')!.input);
if (!parsed.ok) throw new Error('forschungszulage.json does not parse');
const forschungszulage = parsed.definition;

const notice = (rawNoticeId: string, fields: Partial<NoticeText>): NoticeText => ({ rawNoticeId, lotTitles: [], lotDescriptions: [], ...fields });

describe('termPattern', () => {
    // the three modes exist for German compounds: a short term as a part finds unrelated words
    test('word finds the term alone, not inside a longer word', () => {
        expect(termPattern('ki', 'word').test('Einsatz von KI in der Verwaltung')).toBe(true);
        expect(termPattern('ki', 'word').test('Neubau einer Kita')).toBe(false);
    });

    test('prefix finds words that start with the term', () => {
        expect(termPattern('prototyp', 'prefix').test('Bau von Prototypen')).toBe(true);
        expect(termPattern('prototyp', 'prefix').test('Funktionsprototyp')).toBe(false);
    });

    test('part finds the term inside compounds', () => {
        expect(termPattern('forschung', 'part').test('Auftragsforschung zur Wasserstoffspeicherung')).toBe(true);
    });

    test('a term of several words matches across line breaks, and characters such as & are taken literally', () => {
        expect(termPattern('stand der technik', 'word').test('über den Stand\nder Technik hinaus')).toBe(true);
        expect(termPattern('f&e', 'word').test('F&E-Leistungen')).toBe(true);
        expect(termPattern('f&e', 'word').test('Hof&Ecke')).toBe(false);
    });
});

describe('scoreSignals', () => {
    test('a research contract reaches the set\'s minimum through its words and CPV code', () => {
        const passages = tenderPassages([notice('n1', {
            title: 'Entwicklung eines Demonstrators für die KI-gestützte Leckageortung',
            description: 'Gegenstand ist ein Forschungs- und Entwicklungsvorhaben (F&E) mit Machbarkeitsstudie.',
        })], []);
        const { score, hits } = scoreSignals(forschungszulage.signals, passages, [{ rawNoticeId: 'n1', code: '73100000' }]);

        // entwicklung 1, demonstrator 2, forschung 2, f&e 3, machbarkeitsstudie 2, CPV 73 3
        expect(score).toBe(13);
        expect(score).toBeGreaterThanOrEqual(forschungszulage.signals.minScore);
        expect(hits).toContainEqual(expect.objectContaining({ kind: 'cpv', code: '73000000', noticeCode: '73100000', rawNoticeId: 'n1' }));
    });

    test('a construction contract that mentions development stays below the minimum through the negative CPV weight', () => {
        const passages = tenderPassages([notice('n1', { title: 'Erschließung Baugebiet, Entwicklung Wohnquartier Nord' })], []);
        const { score } = scoreSignals(forschungszulage.signals, passages, [{ rawNoticeId: 'n1', code: '45000000' }]);

        expect(score).toBe(1 - 3);
    });

    test('a term counts once however often it appears, and its evidence is the notice before a document', () => {
        const passages = tenderPassages(
            [notice('n1', { title: 'Prototyp Messsystem', description: 'Prototyp, Prototyp, Prototyp' })],
            [{ documentVersionId: 'v1', path: 'Leistungsbeschreibung.pdf', text: 'Der Prototyp wird im Labor erprobt.' }],
        );
        const { hits } = scoreSignals(forschungszulage.signals, passages, []);
        const prototyp = hits.filter(hit => hit.kind === 'term' && hit.match === 'prototyp');

        expect(prototyp).toHaveLength(1);
        expect(prototyp[0]).toMatchObject({ passageId: 'N1', snippet: 'Prototyp Messsystem' });
    });

    test('a term only the documents have is found there', () => {
        const passages = tenderPassages(
            [notice('n1', { title: 'Dienstleistungen Wasserwirtschaft' })],
            [{ documentVersionId: 'v1', path: 'LB.pdf', text: 'Einleitung\n\nZiel ist eine neuartige Sensorik, deren Machbarkeit offen ist.' }],
        );
        const { hits } = scoreSignals(forschungszulage.signals, passages, []);

        expect(hits).toEqual([expect.objectContaining({ kind: 'term', match: 'neuartig', passageId: 'D1' })]);
        expect(passages.find(passage => passage.id === 'D1')!.source).toEqual({ kind: 'document', documentVersionId: 'v1', path: 'LB.pdf' });
    });
});

describe('tenderPassages', () => {
    test('the same title from TED and the Bekanntmachungsservice is one passage', () => {
        const passages = tenderPassages([
            notice('ted', { title: 'Rahmenvertrag  Laborbedarf' }),
            notice('doe', { title: 'Rahmenvertrag Laborbedarf', lotTitles: ['Los 1: Pipetten'] }),
        ], []);

        expect(passages.map(passage => [passage.id, passage.text])).toEqual([
            ['N1', 'Rahmenvertrag Laborbedarf'],
            ['N2', 'Los 1: Pipetten'],
        ]);
    });
});

describe('chunkText', () => {
    test('short paragraphs are joined up to a chunk, and a long one without blank lines is cut at sentence ends', () => {
        const sentence = 'Dies ist ein Satz über die Leistung. ';
        const chunks = chunkText(`Kapitel 1\n\nKurzer Absatz.\n\n${sentence.repeat(100)}`);

        expect(chunks[0]).toBe('Kapitel 1\nKurzer Absatz.');
        expect(chunks.length).toBeGreaterThan(3);
        for (const chunk of chunks.slice(1)) {
            expect(chunk.length).toBeLessThanOrEqual(1200);
            expect(chunk.endsWith('.')).toBe(true);
        }
    });
});

describe('judgePassages', () => {
    test('a long document gives the judge its passages that say most about the set, and its opening', () => {
        const filler = Array.from({ length: 200 }, (_, index) => `Abschnitt ${index}: Allgemeine Vertragsbedingungen und Formalien. ${'Text '.repeat(200)}`);
        filler[150] = 'Die Machbarkeitsstudie untersucht neuartige Verfahren mit offenem Ergebnis.';
        const passages = tenderPassages(
            [notice('n1', { title: 'Studie' })],
            [{ documentVersionId: 'v1', path: 'LB.pdf', text: filler.join('\n\n') }],
        );
        const chosen = judgePassages(forschungszulage.signals, passages);
        const texts = chosen.map(passage => passage.text);

        expect(texts[0]).toBe('Studie');
        expect(texts.some(text => text.startsWith('Abschnitt 0:'))).toBe(true);
        expect(texts.some(text => text.includes('Machbarkeitsstudie'))).toBe(true);
        expect(chosen.length).toBeLessThan(passages.length);
        expect(chosen.reduce((sum, passage) => sum + passage.text.length, 0)).toBeLessThanOrEqual(60_000);
    });
});

describe('matchesRule', () => {
    const rule = forschungszulage.judge.match;
    const yes = { 'new-knowledge': true, 'uncertain-outcome': true, systematic: true, routine: false, purchase: false };

    test('R&D needs yes to all three criteria and no to routine and purchase', () => {
        expect(matchesRule(rule, yes)).toBe(true);
        expect(matchesRule(rule, { ...yes, 'uncertain-outcome': false })).toBe(false);
        expect(matchesRule(rule, { ...yes, purchase: true })).toBe(false);
    });

    test('anyOf asks for at least one yes', () => {
        const anyOf = { allOf: [], anyOf: ['a', 'b'], noneOf: [] };
        expect(matchesRule(anyOf, { a: false, b: true })).toBe(true);
        expect(matchesRule(anyOf, { a: false, b: false })).toBe(false);
    });
});

test('a snippet is cut at word edges with ellipses', () => {
    const text = `${'wort '.repeat(60)}Prototyp ${'wort '.repeat(60)}`;
    const snippet = snippetAround(text, text.indexOf('Prototyp'), 8);

    expect(snippet.startsWith('…wort')).toBe(true);
    expect(snippet.endsWith('wort…')).toBe(true);
    expect(snippet).toContain('Prototyp');
});
