import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { blobPath, storeBlob } from '../src/blobs';

const sha256Of = (text: string) => new Bun.CryptoHasher('sha256').update(text).digest('hex');

describe('storeBlob', () => {
    let root: string;

    beforeEach(async () => {
        root = await mkdtemp(join(tmpdir(), 'ignite-blobs-'));
    });
    afterEach(() => rm(root, { recursive: true, force: true }));

    test('stores the bytes under their sha256 and reads the type without parameters', async () => {
        const blob = await storeBlob(root, new Response('%PDF-1.7', { headers: { 'content-type': 'application/pdf; charset=ISO-8859-1' } }));

        expect(blob).toEqual({ sha256: sha256Of('%PDF-1.7'), size: 8, mimeType: 'application/pdf' });
        expect(await Bun.file(blobPath(root, blob.sha256)).text()).toBe('%PDF-1.7');
        expect(blobPath(root, blob.sha256)).toBe(join(root, blob.sha256.slice(0, 2), blob.sha256));
    });

    test('stores the same content once and leaves no temporary files', async () => {
        const first = await storeBlob(root, new Response('Leistungsverzeichnis'));
        const second = await storeBlob(root, new Response('Leistungsverzeichnis'));

        expect(second.sha256).toBe(first.sha256);
        expect(await readdir(join(root, first.sha256.slice(0, 2)))).toEqual([first.sha256]);
        expect(await readdir(join(root, 'tmp'))).toEqual([]);
    });

    test('removes the temporary file when the download breaks off', async () => {
        const broken = new ReadableStream({
            pull: controller => controller.error(new Error('connection reset')),
        });

        await expect(storeBlob(root, new Response(broken))).rejects.toThrow('connection reset');
        expect(await readdir(join(root, 'tmp'))).toEqual([]);
    });
});
