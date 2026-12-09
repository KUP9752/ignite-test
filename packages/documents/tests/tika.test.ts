import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { extractText } from '../src/tika';

// stands in for Tika: answers by what the file says it is
let tika: ReturnType<typeof Bun.serve>;
const received: { method: string; path: string; body: string }[] = [];

beforeAll(() => {
    tika = Bun.serve({
        port: 0,
        fetch: async request => {
            const body = await request.text();
            received.push({ method: request.method, path: new URL(request.url).pathname, body });
            if (body === 'encrypted') return new Response('Unprocessable', { status: 422 });
            if (body === 'crash') return new Response('java.lang.OutOfMemoryError', { status: 500 });
            return new Response(`\n\n  text of ${body}\n\n`);
        },
    });
});
afterAll(() => tika.stop(true));

describe('extractText', () => {
    test('puts the file to /tika/text and returns its text, trimmed', async () => {
        const result = await extractText(tika.url.href, new Blob(['%PDF-1.7']));

        expect(result).toEqual({ status: 'done', text: 'text of %PDF-1.7' });
        expect(received.at(-1)).toEqual({ method: 'PUT', path: '/tika/text', body: '%PDF-1.7' });
    });

    test('a file Tika cannot read fails for good', async () => {
        expect(await extractText(tika.url.href, new Blob(['encrypted']))).toEqual({ status: 'failed', reason: 'Tika: HTTP 422' });
    });

    test('a Tika error throws, so the job is tried again', async () => {
        await expect(extractText(tika.url.href, new Blob(['crash']))).rejects.toThrow('HTTP 500');
    });
});
