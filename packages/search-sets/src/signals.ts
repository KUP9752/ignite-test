import { sumBy } from 'remeda';
import { cpvPrefix, normalizeCpvCode } from './cpv';
import type { SearchSetDefinition, TermMode } from './definition';
import type { Passage } from './passages';

type Signals = SearchSetDefinition['signals'];

export type TermHit = {
    kind: 'term';
    match: string;
    weight: number;
    passageId: string;
    // the words around the first place it was found
    snippet: string;
};

export type CpvHit = {
    kind: 'cpv';
    // the code the set names
    code: string;
    weight: number;
    rawNoticeId: string;
    // the notice's code that falls under it
    noticeCode: string;
};

export type SignalHit = TermHit | CpvHit;

export type SignalScore = { score: number; hits: SignalHit[] };

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const letter = '[\\p{L}\\p{N}]';

/** A term as a regular expression: any whitespace between its words, and word edges by its mode. */
export const termPattern = (match: string, as: TermMode) => {
    const body = match.split(' ').map(escape).join('\\s+');
    const start = as === 'part' ? '' : `(?<!${letter})`;
    const end = as === 'word' ? `(?!${letter})` : '';
    return new RegExp(`${start}${body}${end}`, 'iu');
};

const snippetRadius = 120;

/** The words around a match, cut at word edges, with an ellipsis where the text goes on. */
export const snippetAround = (text: string, index: number, length: number) => {
    let start = Math.max(0, index - snippetRadius);
    let end = Math.min(text.length, index + length + snippetRadius);
    if (start > 0) start = text.indexOf(' ', start) + 1 || start;
    if (end < text.length) {
        const cut = text.lastIndexOf(' ', end);
        if (cut > index + length) end = cut;
    }
    return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
};

const cpvHits = (signals: Signals, noticeCodes: readonly { rawNoticeId: string; code: string }[]): CpvHit[] =>
    signals.cpv.flatMap(({ code, weight }) => {
        const prefix = cpvPrefix(code);
        const found = noticeCodes.find(entry => normalizeCpvCode(entry.code).startsWith(prefix));
        return found ? [{ kind: 'cpv' as const, code, weight, rawNoticeId: found.rawNoticeId, noticeCode: found.code }] : [];
    });

/**
 * Scores a tender by its set's signals: each term found anywhere in its passages and each CPV code
 * one of its notices falls under counts once, with its weight. Notice passages come first, so a
 * term's evidence is the notice when the notice has it.
 */
export const scoreSignals = (
    signals: Signals,
    passages: readonly Passage[],
    noticeCodes: readonly { rawNoticeId: string; code: string }[],
): SignalScore => {
    const termHits = signals.terms.flatMap(({ match, as, weight }): TermHit[] => {
        const pattern = termPattern(match, as);
        for (const passage of passages) {
            const found = pattern.exec(passage.text);
            if (found) return [{ kind: 'term', match, weight, passageId: passage.id, snippet: snippetAround(passage.text, found.index, found[0].length) }];
        }
        return [];
    });

    const hits = [...termHits, ...cpvHits(signals, noticeCodes)];
    return { score: sumBy(hits, hit => hit.weight), hits };
};

/** What the set's positive terms add up to in one passage: how much it says about what the set looks for. */
const passageWeight = (signals: Signals, passage: Passage) =>
    sumBy(signals.terms.filter(term => term.weight > 0 && termPattern(term.match, term.as).test(passage.text)), term => term.weight);

// about 15k tokens: enough for the notices and the documents' telling parts, cheap with a small model
const judgeBudget = 60_000;
const noticePassageMax = 4_000;

/**
 * The passages the judge reads: every notice passage, then the document passages the set's terms
 * weigh most, then each document's opening, until the budget is spent. They keep the tender's order.
 * A notice passage over noticePassageMax is cut short; a document passage is whole or left out.
 */
export const judgePassages = (signals: Signals, passages: readonly Passage[]): Passage[] => {
    const chosen = new Set<string>();
    let spent = 0;
    const take = (passage: Passage, length: number) => {
        if (chosen.has(passage.id) || spent + length > judgeBudget) return;
        chosen.add(passage.id);
        spent += length;
    };

    const notices = passages.filter(passage => passage.source.kind === 'notice');
    for (const passage of notices) take(passage, Math.min(passage.text.length, noticePassageMax));

    const documents = passages.filter(passage => passage.source.kind === 'document');
    const weighed = documents
        .map((passage, order) => ({ passage, order, weight: passageWeight(signals, passage) }))
        .filter(entry => entry.weight > 0)
        .sort((a, b) => b.weight - a.weight || a.order - b.order);
    for (const { passage } of weighed) take(passage, passage.text.length);

    const openings = new Set<string>();
    for (const passage of documents) {
        if (passage.source.kind !== 'document' || openings.has(passage.source.path)) continue;
        openings.add(passage.source.path);
        take(passage, passage.text.length);
    }

    return passages
        .filter(passage => chosen.has(passage.id))
        .map(passage => passage.source.kind === 'notice' && passage.text.length > noticePassageMax
            ? { ...passage, text: `${passage.text.slice(0, noticePassageMax)}…` }
            : passage);
};
