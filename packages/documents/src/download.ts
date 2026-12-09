import { rename } from 'node:fs/promises';
import { join } from 'node:path';
import { isNullish } from 'remeda';
import { platformFetcher, type DocumentPage, type PlatformFetcher } from './fetchers';

/** A name from a platform as one path segment that is safe on any file system. */
export const safeSegment = (name: string) => {
    const safe = name.replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').replace(/[. ]+$/, '');
    return safe === '' ? '_' : safe;
};

export type PageDownload =
    | { status: 'ok'; dir: string; downloaded: number; kept: number; bytes: number }
    | { status: 'restricted' | 'not_found' | 'unsupported' };

/**
 * Downloads a page's files to `<root>/<platform>/<host>/<tender>/<folder>/<name>`.
 * A file already there is kept, so a run that stopped part way can be repeated.
 */
export const downloadPage = async (
    page: DocumentPage,
    root: string,
    fetcher: PlatformFetcher | undefined = platformFetcher(page.platform),
): Promise<PageDownload> => {
    if (isNullish(fetcher)) return { status: 'unsupported' };

    const listing = await fetcher.open(page);
    if (listing.status !== 'ok') return { status: listing.status };

    const dir = join(root, ...[page.platform, page.host, page.tenderKey].map(safeSegment));
    let downloaded = 0;
    let bytes = 0;

    for (const file of listing.files) {
        const target = join(dir, ...file.path.split('/').map(safeSegment));
        if (await Bun.file(target).exists()) continue;

        // a download cut short leaves only the .part file behind, so the next run fetches it again
        const part = `${target}.part`;
        bytes += await Bun.write(part, await listing.download(file));
        await rename(part, target);
        downloaded += 1;
    }

    return { status: 'ok', dir, downloaded, kept: listing.files.length - downloaded, bytes };
};
