import { describe, expect, mock, test } from 'bun:test';
import { parseSearchSetDefinition, readDefinitionFiles, tenderPassages, type Passage } from '@ignite/search-sets';
import { readVerdict, type JudgeClient, type Verdict } from '../../src/evaluations/judge';
import { citedEvidence, evaluate, evidenceOf } from '../../src/evaluations/result';

const definitions = await readDefinitionFiles();
const parsed = parseSearchSetDefinition(definitions.find(file => file.key === 'forschungszulage')!.input);
if (!parsed.ok) throw new Error('forschungszulage.json does not parse');
const forschungszulage = parsed.definition;
const judgeOf = forschungszulage.judge;

const stubJudge = (verdict: Verdict | ((passages: readonly Passage[]) => Verdict)): JudgeClient & { ask: ReturnType<typeof mock> } => ({
    ask: mock(async (_judge, passages: readonly Passage[]) => (typeof verdict === 'function' ? verdict(passages) : verdict)),
});

const answers = (yes: string[], passageIds: string[] = []) => ({
    ok: true as const,
    answers: judgeOf.questions.map(({ id }) => ({ questionId: id, answer: yes.includes(id), reason: `${id} reason`, passageIds: yes.includes(id) ? passageIds : [], quote: '' })),
});

// a research contract as notices word them: CPV 73 and the words of a study with an open outcome
const research = tenderPassages([{
    rawNoticeId: 'n1',
    title: 'Entwicklung eines Demonstrators zur KI-gestützten Leckageortung in Trinkwassernetzen',
    description: 'Forschungs- und Entwicklungsleistung: neuartige Sensorik, deren Machbarkeit offen ist, in drei Phasen mit Feldversuchen.',
    lotTitles: [],
    lotDescriptions: [],
}], [{ documentVersionId: 'v1', path: 'Leistungsbeschreibung.pdf', text: 'Phase 1: Laborversuche. Phase 2: Prototyp. Phase 3: Erprobung im Netz.' }]);
const researchCpv = [{ rawNoticeId: 'n1', code: '73100000' }];

// tree care whose only research words are the name of a standards body, the FLL
const treeCare = tenderPassages([{
    rawNoticeId: 'n2',
    title: 'Friedhöfe - Baumrodungen und Kronenpflege',
    lotTitles: [],
    lotDescriptions: ['Am gesamten Baum ist eine Kronenpflege gemäß Forschungsgesellschaft Landschaftsentwicklung Landschaftsbau ZTV-Baumpflege durchzuführen.'],
}], []);

describe('evaluate', () => {
    test('a tender below the set\'s minimum is not put to the judge', async () => {
        const judge = stubJudge(answers([]));
        const result = await evaluate(forschungszulage, treeCare, [{ rawNoticeId: 'n2', code: '77211300' }], judge);

        expect(result.outcome).toBe('below-threshold');
        expect(judge.ask).not.toHaveBeenCalled();
    });

    test('without a judge, a tender above the minimum is kept as not judged, with its signal score', async () => {
        const result = await evaluate(forschungszulage, research, researchCpv, null);

        expect(result.outcome).toBe('not-judged');
        expect(result.signals.score).toBeGreaterThanOrEqual(forschungszulage.signals.minScore);
    });

    test('yes to the three R&D criteria makes a match, with the passages the judge cited as evidence', async () => {
        const judge = stubJudge(answers(['new-knowledge', 'uncertain-outcome', 'systematic'], ['N2', 'D1']));
        const result = await evaluate(forschungszulage, research, researchCpv, judge);

        expect(result.outcome).toBe('match');
        const evidence = evidenceOf(result, research);
        expect(evidence.filter(entry => entry.kind === 'answer' && entry.label === 'systematic')).toEqual([
            expect.objectContaining({ passage: research[1]!.text.slice(0, 300), rawNoticeId: 'n1', noticeField: 'description' }),
            expect.objectContaining({ documentVersionId: 'v1', documentPath: 'Leistungsbeschreibung.pdf' }),
        ]);
        expect(evidence).toContainEqual(expect.objectContaining({ kind: 'cpv', label: '73000000', passage: 'CPV 73100000', rawNoticeId: 'n1' }));
    });

    test('a yes to a noneOf question (a purchase) makes no match, however the criteria are answered', async () => {
        const judge = stubJudge(answers(['new-knowledge', 'uncertain-outcome', 'systematic', 'purchase']));

        expect((await evaluate(forschungszulage, research, researchCpv, judge)).outcome).toBe('no-match');
    });

    test('an answer that can\'t be used is kept as judge-failed, with no answer evidence', async () => {
        const result = await evaluate(forschungszulage, research, researchCpv, stubJudge({ ok: false, error: 'The judge left out: purchase' }));

        expect(result.outcome).toBe('judge-failed');
        expect(evidenceOf(result, research).filter(entry => entry.kind === 'answer')).toEqual([]);
    });
});

describe('readVerdict', () => {
    const passages = research;
    const all = (overrides: Record<string, unknown> = {}) => JSON.stringify({
        answers: judgeOf.questions.map(({ id }) => ({ question: id, answer: false, passages: [], reason: ' none ', ...overrides })),
    });

    test('reads one answer per question, in the set\'s order, trimmed', () => {
        const verdict = readVerdict(judgeOf, passages, all());

        expect(verdict.ok && verdict.answers.map(answer => [answer.questionId, answer.reason])).toEqual(judgeOf.questions.map(({ id }) => [id, 'none']));
    });

    test('drops passage ids the judge was not given, and keeps at most three', () => {
        const verdict = readVerdict(judgeOf, passages, all({ passages: ['N1', 'X9', 'N2', 'D1', 'N1'] }));

        expect(verdict.ok && verdict.answers[0]!.passageIds).toEqual(['N1', 'N2', 'D1']);
    });

    test('an answer missing a question, or not JSON, can\'t be used', () => {
        const partial = JSON.stringify({ answers: [{ question: 'routine', answer: false, passages: [], reason: '' }] });

        expect(readVerdict(judgeOf, passages, partial)).toMatchObject({ ok: false, error: expect.stringContaining('new-knowledge') });
        expect(readVerdict(judgeOf, passages, 'Sorry')).toMatchObject({ ok: false });
    });
});

describe('citedEvidence', () => {
    const answer = { questionId: 'systematic', answer: true, reason: 'phases', passageIds: ['N2', 'D1'] };

    test('a quote one of the cited passages holds is the evidence, with that passage as its source', () => {
        const evidence = citedEvidence({ ...answer, quote: 'Phase 2:  Prototyp.' }, [research[1]!, research[2]!]);

        expect(evidence).toEqual([expect.objectContaining({ passage: 'Phase 2: Prototyp.', documentVersionId: 'v1', documentPath: 'Leistungsbeschreibung.pdf' })]);
    });

    test('a quote no cited passage holds is not kept: each cited passage shows its opening instead', () => {
        const evidence = citedEvidence({ ...answer, quote: 'Ein Satz, den es nicht gibt.' }, [research[1]!, research[2]!]);

        expect(evidence.map(entry => entry.passage)).toEqual([research[1]!.text, research[2]!.text]);
    });
});
