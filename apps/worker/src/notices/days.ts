import { isNullish, times } from 'remeda';

/** The register holds German notices, so a notice's day is a day in German time. */
export const noticeTimeZone = 'Europe/Berlin';

/**
 * How many of the latest days, today included, are fetched again on every plan run.
 * Today is open until the source has published all of it, and yesterday stays open
 * for any notice that reaches the source's search after the day it is dated.
 */
export const openDayCount = 2;

export type DayPlanInput = {
    /** The source's earliest day worth loading. */
    startDay: Temporal.PlainDate;
    /** The source's cursor; unset before its first run. */
    lastLoadedOn: Temporal.PlainDate | undefined;
    today: Temporal.PlainDate;
};

export type DayPlan = {
    /** Days to fetch on this run, oldest first. */
    days: Temporal.PlainDate[];
    /** The new cursor: the latest day that won't be fetched again. */
    lastLoadedOn: Temporal.PlainDate;
};

const laterOf = (a: Temporal.PlainDate, b: Temporal.PlainDate) =>
    Temporal.PlainDate.compare(a, b) >= 0 ? a : b;

/**
 * Every day after the cursor through today, or every day from the start day on a first run.
 * The cursor then moves to the last day before the open days, and never moves back.
 */
export const planDays = ({ startDay, lastLoadedOn, today }: DayPlanInput): DayPlan => {
    const from = isNullish(lastLoadedOn) ? startDay : laterOf(startDay, lastLoadedOn.add({ days: 1 }));
    const lastClosedDay = today.subtract({ days: openDayCount });

    return {
        // a cursor ahead of today gives a negative count, and times() returns no days for it
        days: times(from.until(today).days + 1, offset => from.add({ days: offset })),
        lastLoadedOn: isNullish(lastLoadedOn) ? lastClosedDay : laterOf(lastLoadedOn, lastClosedDay),
    };
};
