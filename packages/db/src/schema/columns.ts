import { customType } from 'drizzle-orm/pg-core';

/**
 * A calendar day as a Temporal.PlainDate, stored as `date`.
 * Bun's driver reads `date` as a Date at UTC midnight, so the day is its UTC date part.
 */
export const plainDate = customType<{ data: Temporal.PlainDate; driverData: string | Date }>({
    dataType: () => 'date',
    toDriver: day => day.toString({ calendarName: 'never' }),
    fromDriver: value => Temporal.PlainDate.from(typeof value === 'string' ? value : value.toISOString().slice(0, 10)),
});

/**
 * jsonb that hands objects to Bun untouched. drizzle's own jsonb() stringifies the value first,
 * and Bun then stores that string as a JSON string: jsonb_typeof() is 'string' and payload->'field' is null.
 */
export const jsonbObject = <T>() =>
    customType<{ data: T; driverData: unknown }>({
        dataType: () => 'jsonb',
        toDriver: value => value,
        fromDriver: value => (typeof value === 'string' ? JSON.parse(value) : value) as T,
    })();
