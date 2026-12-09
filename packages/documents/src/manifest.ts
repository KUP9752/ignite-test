import { sortBy } from 'remeda';
import type { RemoteFile } from './fetchers';

/** Changes when a file is added, removed or shows a new version, so an unchanged page needs no downloads. */
export const manifestHash = (files: readonly RemoteFile[]) =>
    new Bun.CryptoHasher('sha256')
        .update(JSON.stringify(sortBy(files, ({ path }) => path).map(({ path, version }) => [path, version ?? null])))
        .digest('hex');
