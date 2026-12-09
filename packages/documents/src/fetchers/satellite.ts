import { isNullish } from 'remeda';
import type { PlatformFetcher } from './types';

const listTimeoutMs = 60_000;
const downloadTimeoutMs = 10 * 60_000;

// links are relative to the documents page; archive/ is every other file again as one ZIP, and
// preview/<folder>/<name> a viewer for one of them
const fileLink = /^\.\/documents\/(?!archive\/)([^/;?]+)\/([^/;?]+)(?:;jsessionid=[^?]*)?(\?.*)?$/;

const withoutSession = (url: string) => url.replace(/;jsessionid=[^?#/]*/, '');

// the server form-encodes a file name and then percent-encodes it again as a path segment
const decodeName = (segment: string) => {
    try {
        return decodeURIComponent(decodeURIComponent(segment).replaceAll('+', ' '));
    } catch {
        return segment;
    }
};

export type SatelliteFile = { path: string; url: string };

/** The files listed on a documents page, read from its HTML; `pageUrl` is where the page was served from. */
export const parseSatelliteFiles = (html: string, pageUrl: string): SatelliteFile[] => {
    const files = new Map<string, string>();
    const base = withoutSession(pageUrl);

    new HTMLRewriter()
        .on('a[href^="./documents/"]', {
            element: link => {
                const href = link.getAttribute('href') ?? '';
                const match = fileLink.exec(href);
                if (isNullish(match)) return;

                const [, folder = '', name = ''] = match;
                files.set(`${decodeName(folder)}/${decodeName(name)}`, new URL(withoutSession(href), base).href);
            },
        })
        .transform(html);

    return [...files].map(([path, url]) => ({ path, url }));
};

/** cosinex Vergabemarktplatz, whose public pages sit under /Satellite/ or /VMPSatellite/. */
export const satelliteFetcher: PlatformFetcher = {
    platform: 'satellite',
    open: async page => {
        const response = await fetch(page.url, { signal: AbortSignal.timeout(listTimeoutMs) });

        if (response.status === 404) return { status: 'not_found' };

        if (!response.ok) throw new Error(`${page.url}: HTTP ${response.status}`);
        
        // a tender whose documents need a login redirects to its overview
        if (!/\/documents(?:;|$)/.test(new URL(response.url).pathname)) return { status: 'restricted' };

        const files = parseSatelliteFiles(await response.text(), response.url);
        const urls = new Map(files.map(({ path, url }) => [path, url]));

        return {
            status: 'ok',
            files: files.map(({ path }) => ({ path })),
            download: async ({ path }) => {
                const url = urls.get(path);
                if (isNullish(url)) throw new Error(`${page.url}: no file ${path}`);

                const file = await fetch(url, { signal: AbortSignal.timeout(downloadTimeoutMs) });
                if (!file.ok) throw new Error(`${url}: HTTP ${file.status}`);
                return file;
            },
        };
    },
};
