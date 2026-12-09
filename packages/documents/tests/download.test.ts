import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadPage, safeSegment } from '../src/download';
import type { PlatformFetcher } from '../src/fetchers';

describe('safeSegment', () => {
    test.each([
        ['Leistungsbeschreibung.pdf', 'Leistungsbeschreibung.pdf'],
        ['..', '_'],
        ['.', '_'],
        ['../../etc/passwd', '.._.._etc_passwd'],
        ['Los 1: Planung?.pdf', 'Los 1_ Planung_.pdf'],
        ['Anlage. ', 'Anlage'],
        ['', '_'],
    ])('%p is %p', (name, safe) => {
        expect(safeSegment(name)).toBe(safe);
    });
});

describe('downloadPage', () => {
    let root: string;
    let requested: string[];

    beforeEach(async () => {
        root = await mkdtemp(join(tmpdir(), 'ignite-documents-'));
        requested = [];
    });
    afterEach(() => rm(root, { recursive: true, force: true }));

    const page = { platform: 'test', host: 'vergabe.example.de', tenderKey: 'T/1', url: 'https://vergabe.example.de/T/1' };

    const fetcherOf = (paths: string[]): PlatformFetcher => ({
        platform: 'test',
        open: async () => ({
            status: 'ok',
            files: paths.map(path => ({ path })),
            download: async ({ path }) => {
                requested.push(path);
                return new Response(`content of ${path}`);
            },
        }),
    });

    test('writes each file under its platform, host and tender, inside the root', async () => {
        const result = await downloadPage(page, root, fetcherOf(['address/A-1.pdf', '../../escape.pdf']));

        const dir = join(root, 'test', 'vergabe.example.de', 'T_1');
        expect(result).toEqual({ status: 'ok', dir, downloaded: 2, kept: 0, bytes: 53 });
        expect(await Bun.file(join(dir, 'address', 'A-1.pdf')).text()).toBe('content of address/A-1.pdf');
        expect((await readdir(dir)).sort()).toEqual(['_', 'address']);
    });

    test('keeps files already downloaded', async () => {
        const fetcher = fetcherOf(['a/1.pdf', 'a/2.pdf']);
        await Bun.write(join(root, 'test', 'vergabe.example.de', 'T_1', 'a', '1.pdf'), 'earlier');

        const result = await downloadPage(page, root, fetcher);

        expect(result).toMatchObject({ downloaded: 1, kept: 1 });
        expect(requested).toEqual(['a/2.pdf']);
    });

    test('passes on a page it cannot read', async () => {
        const restricted: PlatformFetcher = { platform: 'test', open: async () => ({ status: 'restricted' }) };

        expect(await downloadPage(page, root, restricted)).toEqual({ status: 'restricted' });
        expect(await downloadPage({ ...page, platform: 'generic' }, root)).toEqual({ status: 'unsupported' });
    });
});
