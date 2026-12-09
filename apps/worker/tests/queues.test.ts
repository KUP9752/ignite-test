import { describe, expect, test } from 'bun:test';
import { readJobData, type QueueData } from '../src/queues';

// what pg-boss hands back: the data went in through JSON.stringify and comes out as parsed JSON
const stored = (data: object): unknown => JSON.parse(JSON.stringify(data));

describe('readJobData', () => {
    test('a fetch-day job gets its day back as a PlainDate', () => {
        const sent: QueueData['notices.fetch-day'] = { source: 'ted', day: Temporal.PlainDate.from('2024-02-29') };

        const read = readJobData('notices.fetch-day', stored(sent));

        expect(read.source).toBe('ted');
        expect(read.day).toBeInstanceOf(Temporal.PlainDate);
        expect(read.day.toString()).toBe('2024-02-29');
    });

    test('a dead-lettered fetch-day job reads the same way', () => {
        const sent: QueueData['notices.fetch-day.failed'] = { source: 'ted', day: Temporal.PlainDate.from('2024-01-05') };

        expect(readJobData('notices.fetch-day.failed', stored(sent)).day.toString()).toBe('2024-01-05');
    });

    test('a day that is not ISO text fails the job', () => {
        expect(() => readJobData('notices.fetch-day', { source: 'ted', day: '05.01.2024' })).toThrow();
    });

    test('data missing a field fails the job', () => {
        expect(() => readJobData('notices.plan', {})).toThrow();
    });

    test('a document check needs the id of a documentLink', () => {
        const documentLinkId = '0b6bd1c6-3c4f-4a4f-9a52-5e0f3c1d2e7a';

        expect(readJobData('documents.check', stored({ documentLinkId }))).toEqual({ documentLinkId });
        expect(() => readJobData('documents.check', { documentLinkId: 'CXP4Y5P4DT4' })).toThrow();
    });

    test('a text extraction needs a sha256 in lowercase hex', () => {
        const sha256 = 'dae0cb1e74aa97e78a822ca02721a26928c2d1e3fd3803443e9491a76f7242a4';

        expect(readJobData('documents.extract', stored({ sha256 }))).toEqual({ sha256 });
        expect(() => readJobData('documents.extract', { sha256: '../../etc/passwd' })).toThrow();
    });
});
