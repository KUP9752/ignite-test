import { isEmpty, isNullish, isString } from 'remeda';
import type { NoticeDocuments } from '../adapter';

// TED gives a field as one value or as a list, one per lot
const values = (value: unknown): unknown[] => (isNullish(value) ? [] : Array.isArray(value) ? value : [value]);

const urls = (value: unknown) => new Set(values(value).filter(isString));

// a date and a time per lot, each with its offset, such as 2027-01-12+01:00 and 10:20:00+01:00
const datePattern = /^(\d{4}-\d{2}-\d{2})(Z|[+-]\d{2}:\d{2})$/;
const timePattern = /^(\d{2}:\d{2}:\d{2})(Z|[+-]\d{2}:\d{2})$/;

const lotDeadlines = (dates: unknown, times: unknown): Date[] => {
    const lotTimes = values(times);
    return values(dates).flatMap((date, lot) => {
        const day = isString(date) ? datePattern.exec(date) : null;
        if (isNullish(day)) return [];
        const time = lotTimes[lot];
        const at = isString(time) ? timePattern.exec(time) : null;
        // a lot without a time is due by the end of its day
        const deadline = new Date(isNullish(at) ? `${day[1]}T23:59:59${day[2]}` : `${day[1]}T${at[1]}${at[2]}`);
        return Number.isNaN(deadline.getTime()) ? [] : [deadline];
    });
};

/**
 * BT-15 (document-url-lot) is the open documents, BT-615 (document-restricted-url-lot) the restricted
 * ones; a URL in both is open. BT-718 (change-procurement-documents) is set on change notices.
 * BT-131 and BT-1311 are the deadlines for tenders and for requests to take part.
 */
export const tedNoticeDocuments = (payload: Record<string, unknown>): NoticeDocuments => {
    const open = urls(payload['document-url-lot']);
    const restricted = urls(payload['document-restricted-url-lot']).difference(open);
    const deadlines = [
        ...lotDeadlines(payload['deadline-receipt-tender-date-lot'], payload['deadline-receipt-tender-time-lot']),
        ...lotDeadlines(payload['deadline-receipt-request-date-lot'], payload['deadline-receipt-request-time-lot']),
    ];

    return {
        refs: [
            ...[...open].map(url => ({ url, restricted: false })),
            ...[...restricted].map(url => ({ url, restricted: true })),
        ],
        changed: values(payload['change-procurement-documents']).some(flag => flag === true || flag === 'true'),
        ...(isEmpty(deadlines) ? {} : { deadline: new Date(Math.max(...deadlines.map(date => date.getTime()))) }),
    };
};
