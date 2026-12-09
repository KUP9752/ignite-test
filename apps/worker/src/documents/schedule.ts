import { isEmpty, isNullish } from 'remeda';

const hourMs = 3_600_000;

/** A page that was read is checked again a day later. */
export const recheckAt = (now: Date) => new Date(now.getTime() + 24 * hourMs);

/** After the nth failure in a row: 1, 2, 4, 8, 16 hours, then daily. */
export const retryAt = (now: Date, failCount: number) =>
    new Date(now.getTime() + Math.min(2 ** (failCount - 1), 24) * hourMs);

// some 404s pass within minutes, so a page is given up only after 404s over about 15 hours
export const notFoundLimit = 5;

// errors such as timeouts and 500s can last while a platform is down, so a page is given up after errors over about 3 days
const errorLimit = 8;

/** A page that errored is checked again later, or given up once it has errored too often in a row. */
export const afterError = (now: Date, failCount: number) =>
    failCount >= errorLimit
        ? { status: 'failed' as const, nextCheckAt: null }
        : { status: 'failing' as const, nextCheckAt: retryAt(now, failCount) };

// 95% of TED notices that give a deadline are due within 56 days of their publication
const undatedOpenDays = 60;

export type PageNotice = { publishedOn: Temporal.PlainDate; deadline?: Date | undefined };

/**
 * When a page's documents stop changing: the latest deadline among its notices, or, when none of
 * them gives one, 60 days after the latest of them was published.
 */
export const pageClosesAt = (notices: readonly PageNotice[]): Date | undefined => {
    const deadlines = notices.flatMap(({ deadline }) => (isNullish(deadline) ? [] : [deadline.getTime()]));
    if (!isEmpty(deadlines)) return new Date(Math.max(...deadlines));

    const published = notices.map(({ publishedOn }) => publishedOn).sort(Temporal.PlainDate.compare).at(-1);
    return isNullish(published) ? undefined : new Date(published.add({ days: undatedOpenDays }).toString());
};
