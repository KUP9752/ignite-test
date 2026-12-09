import { index, integer, pgTable, real, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { jsonbObject } from './columns';
import { documentVersion } from './documents';
import { rawNotice } from './rawNotice';
import { searchSet } from './searchSet';
import { tender } from './tenders';

/**
 * match and no-match: the judge answered. below-threshold: the signals didn't reach the set's
 * minScore, so the judge wasn't asked. not-judged: they did, but no judge could run (no API key).
 * judge-failed: the judge's answer couldn't be used.
 */
export type EvaluationOutcome = 'match' | 'no-match' | 'below-threshold' | 'not-judged' | 'judge-failed';

export type JudgeAnswer = { answer: boolean; reason: string };

/** One tender against one search set: its signal score and, above the set's minimum, the judge's answers. */
export const evaluation = pgTable('evaluation', {
    id: uuid().primaryKey().defaultRandom(),
    tenderId: uuid().notNull().references(() => tender.id, { onDelete: 'cascade' }),
    searchSetKey: text().notNull().references(() => searchSet.key, { onDelete: 'cascade', onUpdate: 'cascade' }),
    // md5 of the definition it was evaluated with; a changed definition evaluates every tender again
    definitionHash: text().notNull(),
    // md5 of the notices and document texts it read; new ones evaluate the tender again
    inputsHash: text().notNull(),
    outcome: text().$type<EvaluationOutcome>().notNull(),
    score: real().notNull(),
    // by question id; null when the judge wasn't asked or failed
    answers: jsonbObject<Record<string, JudgeAnswer>>(),
    model: text(),
    judgeError: text(),
    // how many passages the judge read out of how many the tender has
    passagesRead: integer(),
    passagesTotal: integer().notNull(),
    evaluatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, t => [
    uniqueIndex('IX_evaluation_tenderId_searchSetKey_uq').on(t.tenderId, t.searchSetKey),
    index('IX_evaluation_searchSetKey_outcome_score').on(t.searchSetKey, t.outcome, t.score),
]);

export type EvidenceKind = 'term' | 'cpv' | 'answer';

/**
 * Why an evaluation came out as it did: a passage and where it was read, a notice field or a
 * document version. A term or CPV code the signals found, or a passage the judge cited for an answer.
 */
export const evaluationEvidence = pgTable('evaluationEvidence', {
    id: uuid().primaryKey().defaultRandom(),
    evaluationId: uuid().notNull().references(() => evaluation.id, { onDelete: 'cascade' }),
    kind: text().$type<EvidenceKind>().notNull(),
    // the term, the set's CPV code, or the question id
    label: text().notNull(),
    weight: real(),
    passage: text().notNull(),
    rawNoticeId: uuid().references(() => rawNotice.id, { onDelete: 'cascade' }),
    // title, description, lotTitles, lotDescriptions or cpv
    noticeField: text(),
    documentVersionId: uuid().references(() => documentVersion.id, { onDelete: 'cascade' }),
    // the file's path on its page, as it was when read
    documentPath: text(),
    position: integer().notNull(),
}, t => [
    index('IX_evaluationEvidence_evaluationId').on(t.evaluationId),
]);

export type Evaluation = typeof evaluation.$inferSelect;
export type EvaluationEvidence = typeof evaluationEvidence.$inferSelect;
