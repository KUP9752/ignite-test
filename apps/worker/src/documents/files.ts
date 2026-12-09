import type { RemoteFile } from '@ignite/documents';
import { isNullish } from 'remeda';

export type StoredFile = {
    id: string;
    path: string;
    remoteVersion: string | null;
    currentSha256: string | null;
    removedAt: Date | null;
};

export type DownloadedFile = RemoteFile & { sha256: string };

/** Listed files that are new, show a new version, came back, or show no version at all. */
export const filesToDownload = (listed: readonly RemoteFile[], stored: readonly StoredFile[]) => {
    const storedByPath = new Map(stored.map(file => [file.path, file]));
    return listed.filter(file => {
        const known = storedByPath.get(file.path);
        return isNullish(known)
            || isNullish(known.currentSha256)
            || !isNullish(known.removedAt)
            || isNullish(file.version)
            || known.remoteVersion !== file.version;
    });
};

/** Downloaded files whose content differs from what was stored for their path. */
export const changedFiles = (downloaded: readonly DownloadedFile[], stored: readonly StoredFile[]) => {
    const storedByPath = new Map(stored.map(file => [file.path, file]));
    return downloaded.filter(file => storedByPath.get(file.path)?.currentSha256 !== file.sha256);
};

/** Stored files that the listing no longer shows. */
export const removedFiles = (listed: readonly RemoteFile[], stored: readonly StoredFile[]) => {
    const listedPaths = new Set(listed.map(({ path }) => path));
    return stored.filter(file => isNullish(file.removedAt) && !listedPaths.has(file.path));
};
