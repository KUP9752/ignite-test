import { describe, expect, test } from 'bun:test';
import { planDays, type DayPlan } from '../../src/notices/days';

const day = (iso: string) => Temporal.PlainDate.from(iso);

// plain strings, so a failing test prints readable days
const asIso = ({ days, lastLoadedOn }: DayPlan) => ({
    days: days.map(planned => planned.toString()),
    lastLoadedOn: lastLoadedOn.toString(),
});

describe('planDays', () => {
    const startDay = day('2024-01-01');

    test('a first run backfills from the start day through today', () => {
        const plan = planDays({ startDay, lastLoadedOn: undefined, today: day('2024-01-05') });

        expect(asIso(plan)).toEqual({
            days: ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04', '2024-01-05'],
            lastLoadedOn: '2024-01-03',
        });
    });

    test('a later run on the same day fetches only the open days again', () => {
        const plan = planDays({ startDay, lastLoadedOn: day('2024-01-03'), today: day('2024-01-05') });

        expect(asIso(plan)).toEqual({ days: ['2024-01-04', '2024-01-05'], lastLoadedOn: '2024-01-03' });
    });

    test('the first run after midnight fetches the day that closes one last time', () => {
        const plan = planDays({ startDay, lastLoadedOn: day('2024-01-03'), today: day('2024-01-06') });

        expect(asIso(plan)).toEqual({
            days: ['2024-01-04', '2024-01-05', '2024-01-06'],
            lastLoadedOn: '2024-01-04',
        });
    });

    test('after downtime it catches up on every missed day', () => {
        const plan = planDays({ startDay, lastLoadedOn: day('2024-01-03'), today: day('2024-01-09') });

        expect(asIso(plan)).toEqual({
            days: ['2024-01-04', '2024-01-05', '2024-01-06', '2024-01-07', '2024-01-08', '2024-01-09'],
            lastLoadedOn: '2024-01-07',
        });
    });

    test('days follow the calendar across a month end in a leap year', () => {
        const plan = planDays({ startDay, lastLoadedOn: day('2024-02-27'), today: day('2024-03-01') });

        expect(asIso(plan).days).toEqual(['2024-02-28', '2024-02-29', '2024-03-01']);
    });

    // a source whose start day is recent: its first run sets the cursor to before that day
    test('a cursor before the start day never fetches days before it', () => {
        const plan = planDays({ startDay: day('2024-01-05'), lastLoadedOn: day('2024-01-02'), today: day('2024-01-06') });

        expect(asIso(plan)).toEqual({ days: ['2024-01-05', '2024-01-06'], lastLoadedOn: '2024-01-04' });
    });

    test('a cursor ahead of today fetches nothing and is not moved back', () => {
        const plan = planDays({ startDay, lastLoadedOn: day('2024-01-09'), today: day('2024-01-05') });

        expect(asIso(plan)).toEqual({ days: [], lastLoadedOn: '2024-01-09' });
    });
});
