import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export type StoredBlob = { sha256: string; size: number; mimeType: string | undefined };

/** Where a blob's bytes sit in the store; the first two hex digits spread the files over 256 folders. */
export const blobPath = (root: string, sha256: string) => join(root, sha256.slice(0, 2), sha256);

/** Streams a download into the store under its sha256. Content already stored is kept as it is. */
export const storeBlob = async (root: string, response: Response): Promise<StoredBlob> => {
    // the temporary file sits in the store, so moving it into place is a rename on one file system
    const temporary = join(root, 'tmp', crypto.randomUUID());
    await mkdir(dirname(temporary), { recursive: true });

    const hasher = new Bun.CryptoHasher('sha256');
    const writer = Bun.file(temporary).writer();
    let size = 0;

    try {
        if (response.body) {
            for await (const chunk of response.body) {
                hasher.update(chunk);
                writer.write(chunk);
                size += chunk.byteLength;
            }
        }
        await writer.end();

        const sha256 = hasher.digest('hex');
        const path = blobPath(root, sha256);
        if (await Bun.file(path).exists()) {
            await rm(temporary);
        } else {
            await mkdir(dirname(path), { recursive: true });
            await rename(temporary, path);
        }

        const mimeType = response.headers.get('content-type')?.split(';')[0]?.trim() || undefined;
        return { sha256, size, mimeType };
    } catch (error) {
        await writer.end();
        await rm(temporary, { force: true });
        throw error;
    }
};
