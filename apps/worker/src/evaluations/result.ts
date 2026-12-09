import type { EvaluationOutcome, evaluationEvidence } from '@ignite/db';
import {
    judgePassages,
    matchesRule,
    scoreSignals,
    type Passage,
    type SearchSetDefinition,
    type SignalScore,
} from '@ignite/search-sets';
import type { JudgeClient, JudgedAnswer, Verdict } from './judge';

export type Result = {
    outcome: EvaluationOutcome;
    signals: SignalScore;
    verdict?: Verdict;
    read?: Passage[];
    model?: string;
};

export type Evidence = Omit<typeof evaluationEvidence.$inferInsert, 'evaluationId' | 'position'>;

const comparable = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

// what a cited passage shows without its quote: its opening
const excerptLength = 300;

/**
 * The evidence for one answer: the judge's quote, kept only when one of the passages it cited
 * holds it word for word (a quote it made up is no evidence), with that passage's source.
 * Without a quote that holds, the opening of each cited passage.
 */
export const citedEvidence = (answer: JudgedAnswer, cited: readonly Passage[]): Evidence[] => {
    const quote = comparable(answer.quote);
    const quoted = quote.length >= 10 ? cited.find(passage => comparable(passage.text).includes(quote)) : undefined;
    if (quoted) return [{ kind: 'answer', label: answer.questionId, passage: answer.quote.replace(/\s+/g, ' ').trim(), ...passageSource(quoted) }];

    return cited.map(passage => ({
        kind: 'answer',
        label: answer.questionId,
        passage: passage.text.length > excerptLength ? `${passage.text.slice(0, excerptLength).replace(/\s\S*$/, '')}…` : passage.text,
        ...passageSource(passage),
    }));
};

const passageSource = ({ source }: Passage) => source.kind === 'notice'
    ? { rawNoticeId: source.rawNoticeId, noticeField: source.field }
    : { documentVersionId: source.documentVersionId, documentPath: source.path };

/** The evidence an evaluation keeps: each signal that hit, and each passage the judge cited for an answer. */
export const evidenceOf = ({ signals, verdict, read }: Result, passages: readonly Passage[]): Evidence[] => {
    const byId = new Map(passages.map(passage => [passage.id, passage]));
    const signalEvidence = signals.hits.map((hit): Evidence => hit.kind === 'term'
        ? { kind: 'term', label: hit.match, weight: hit.weight, passage: hit.snippet, ...passageSource(byId.get(hit.passageId)!) }
        : { kind: 'cpv', label: hit.code, weight: hit.weight, passage: `CPV ${hit.noticeCode}`, rawNoticeId: hit.rawNoticeId, noticeField: 'cpv' });

    const readById = new Map((read ?? []).map(passage => [passage.id, passage]));
    const cited = verdict?.ok ? verdict.answers.flatMap(answer => citedEvidence(answer, answer.passageIds.map(passageId => readById.get(passageId)!))) : [];

    return [...signalEvidence, ...cited];
};

/** Scores the tender for the set, and asks the judge when the score reaches the set's minimum and a judge can run. */
export const evaluate = async (definition: SearchSetDefinition, passages: Passage[], cpv: { rawNoticeId: string; code: string }[], judge: JudgeClient | null): Promise<Result> => {
    const { signals: setSignals, judge: setJudge } = definition;
    const signals = scoreSignals(setSignals, passages, cpv);
    if (signals.score < setSignals.minScore) return { outcome: 'below-threshold', signals };
    if (!judge) return { outcome: 'not-judged', signals };

    const read = judgePassages(setSignals, passages);
    const verdict = await judge.ask(setJudge, read);
    if (!verdict.ok) return { outcome: 'judge-failed', signals, verdict, read, model: setJudge.model };

    const answers = Object.fromEntries(verdict.answers.map(answer => [answer.questionId, answer.answer]));
    return { outcome: matchesRule(setJudge.match, answers) ? 'match' : 'no-match', signals, verdict, read, model: setJudge.model };
};
