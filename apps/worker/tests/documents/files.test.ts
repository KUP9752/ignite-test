import { describe, expect, test } from 'bun:test';
import { changedFiles, filesToDownload, removedFiles, type StoredFile } from '../../src/documents/files';
import { afterError, pageClosesAt, recheckAt, retryAt } from '../../src/documents/schedule';

const stored = (path: string, set: Partial<StoredFile> = {}): StoredFile => ({
    id: `id-${path}`,
    path,
    remoteVersion: `${path} 06.12.2026`,
    currentSha256: `sha-${path}`,
    removedAt: null,
    ...set,
});

const listed = (path: string, version: string | undefined = `${path} 06.12.2026`) => ({ path, version });

describe('filesToDownload', () => {
    test('skips files that show the version already stored', () => {
        expect(filesToDownload([listed('a.pdf')], [stored('a.pdf')])).toEqual([]);
    });

    test('takes new files, new versions, files that came back and files never stored', () => {
        const files = filesToDownload(
            [listed('new.pdf'), listed('dated.pdf', 'dated.pdf 09.12.2026'), listed('back.pdf'), listed('unstored.pdf')],
            [stored('dated.pdf'), stored('back.pdf', { removedAt: new Date() }), stored('unstored.pdf', { currentSha256: null })],
        );

        expect(files.map(({ path }) => path)).toEqual(['new.pdf', 'dated.pdf', 'back.pdf', 'unstored.pdf']);
    });

    test('takes every file of a platform that shows no versions', () => {
        expect(filesToDownload([listed('a.pdf', undefined)], [stored('a.pdf', { remoteVersion: null })])).toHaveLength(1);
    });
});

describe('changedFiles', () => {
    test('keeps only downloads whose content differs from what was stored', () => {
        const downloaded = [
            { ...listed('same.pdf'), sha256: 'sha-same.pdf' },
            { ...listed('edited.pdf'), sha256: 'sha-edited-2' },
            { ...listed('new.pdf'), sha256: 'sha-new' },
        ];

        expect(changedFiles(downloaded, [stored('same.pdf'), stored('edited.pdf')]).map(({ path }) => path))
            .toEqual(['edited.pdf', 'new.pdf']);
    });
});

describe('removedFiles', () => {
    test('finds stored files the listing no longer shows, once', () => {
        const removed = removedFiles(
            [listed('kept.pdf')],
            [stored('kept.pdf'), stored('gone.pdf'), stored('gone-before.pdf', { removedAt: new Date() })],
        );

        expect(removed.map(({ path }) => path)).toEqual(['gone.pdf']);
    });
});

describe('schedule', () => {
    const now = new Date('2026-12-09T10:00:00Z');
    const hoursLater = (date: Date) => (date.getTime() - now.getTime()) / 3_600_000;

    test('a page that was read is checked again a day later', () => {
        expect(hoursLater(recheckAt(now))).toBe(24);
    });

    test('failures back off from an hour to a day', () => {
        expect([1, 2, 3, 4, 5, 6, 10].map(failCount => hoursLater(retryAt(now, failCount)))).toEqual([1, 2, 4, 8, 16, 24, 24]);
    });

    test('a page that keeps erroring is given up on the eighth error in a row', () => {
        expect(afterError(now, 7)).toEqual({ status: 'failing', nextCheckAt: retryAt(now, 7) });
        expect(afterError(now, 8)).toEqual({ status: 'failed', nextCheckAt: null });
    });

    const day = (text: string) => Temporal.PlainDate.from(text);

    test('a page closes at the latest deadline of its notices', () => {
        expect(pageClosesAt([
            { publishedOn: day('2026-11-02'), deadline: new Date('2026-12-08T09:00:00Z') },
            { publishedOn: day('2026-11-20'), deadline: new Date('2027-01-12T09:20:00Z') },
            { publishedOn: day('2026-12-01') },
        ])).toEqual(new Date('2027-01-12T09:20:00Z'));
    });

    test('a page whose notices give no deadline closes 60 days after the latest was published', () => {
        expect(pageClosesAt([{ publishedOn: day('2026-11-02') }, { publishedOn: day('2026-12-01') }]))
            .toEqual(new Date('2027-01-30T00:00:00Z'));
    });

    test('a page without notices never closes', () => {
        expect(pageClosesAt([])).toBeUndefined();
    });
});
