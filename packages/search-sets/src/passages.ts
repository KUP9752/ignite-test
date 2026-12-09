/** The notice fields whose text is read, as NormalizedNotice names them. */
export type NoticeField = 'title' | 'description' | 'lotTitles' | 'lotDescriptions';

export type PassageSource =
    | { kind: 'notice'; rawNoticeId: string; field: NoticeField }
    | { kind: 'document'; documentVersionId: string; path: string };

/** A piece of a tender's text, and where it was read. Ids are N1, N2… for notices and D1, D2… for documents. */
export type Passage = { id: string; text: string; source: PassageSource };

export type NoticeText = {
    rawNoticeId: string;
    title?: string;
    description?: string;
    lotTitles: string[];
    lotDescriptions: string[];
};

export type DocumentText = { documentVersionId: string; path: string; text: string };

const noticeFields: NoticeField[] = ['title', 'description', 'lotTitles', 'lotDescriptions'];

const fieldTexts = (notice: NoticeText, field: NoticeField) => {
    const value = notice[field];
    return Array.isArray(value) ? value : value === undefined ? [] : [value];
};

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

// a chunk this long gives the judge a paragraph or two of context
const chunkLength = 1200;

/** Splits a document's text into passages of about chunkLength characters, at paragraph and then sentence ends. */
export const chunkText = (text: string): string[] => {
    const paragraphs = text
        .split(/\n\s*\n/)
        .map(oneLine)
        .filter(paragraph => paragraph.length >= 3)
        .flatMap(paragraph => {
            if (paragraph.length <= chunkLength * 1.5) return [paragraph];
            // a page of text without blank lines: cut it at sentence ends, or hard when a sentence runs on
            return paragraph.match(new RegExp(`.{1,${chunkLength}}(?:[.!?;:](?=\\s)|$)|.{1,${chunkLength}}`, 'gs'))!.map(oneLine);
        });

    const chunks: string[] = [];
    for (const paragraph of paragraphs) {
        const last = chunks.at(-1);
        if (last !== undefined && last.length + paragraph.length < chunkLength) chunks[chunks.length - 1] = `${last}\n${paragraph}`;
        else chunks.push(paragraph);
    }
    return chunks.filter(chunk => chunk.length > 0);
};

/**
 * A tender's text as passages: each notice's title, description and lots, then each document in chunks.
 * A text more than one notice gives (TED and the Bekanntmachungsservice publish the same one) is kept once.
 */
export const tenderPassages = (notices: readonly NoticeText[], documents: readonly DocumentText[]): Passage[] => {
    const seen = new Set<string>();
    const passages: Passage[] = [];

    for (const notice of notices) {
        for (const field of noticeFields) {
            for (const text of fieldTexts(notice, field)) {
                const clean = oneLine(text);
                if (clean.length === 0 || seen.has(clean.toLowerCase())) continue;
                seen.add(clean.toLowerCase());
                passages.push({ id: `N${passages.length + 1}`, text: clean, source: { kind: 'notice', rawNoticeId: notice.rawNoticeId, field } });
            }
        }
    }

    let documentCount = 0;
    for (const { documentVersionId, path, text } of documents) {
        for (const chunk of chunkText(text)) {
            if (seen.has(chunk.toLowerCase())) continue;
            seen.add(chunk.toLowerCase());
            documentCount += 1;
            passages.push({ id: `D${documentCount}`, text: chunk, source: { kind: 'document', documentVersionId, path } });
        }
    }

    return passages;
};
