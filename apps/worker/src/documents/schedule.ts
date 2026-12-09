const hourMs = 3_600_000;

/** A page that was read is checked again a day later. */
export const recheckAt = (now: Date) => new Date(now.getTime() + 24 * hourMs);

/** After the nth failure in a row: 1, 2, 4, 8, 16 hours, then daily. */
export const retryAt = (now: Date, failCount: number) =>
    new Date(now.getTime() + Math.min(2 ** (failCount - 1), 24) * hourMs);

// some 404s pass within minutes, so a page is given up only after 404s over about 15 hours
export const notFoundLimit = 5;
