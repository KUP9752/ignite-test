import type { DocumentLinkKey } from '../match';

export type DocumentPage = Pick<DocumentLinkKey, 'platform' | 'host' | 'tenderKey' | 'url'>;

export type RemoteFile = {
    /** `<folder>/<name>` as the platform files it, unique on its page. Untrusted: not a safe file system path. */
    path: string;
    /** What the platform shows of the file (a date, a size), which changes when the file does; left out where it shows nothing. */
    version?: string;
};

export type PageListing = {
    status: 'ok';
    files: RemoteFile[];
    download(file: RemoteFile): Promise<Response>
}| {
    status: 'restricted' | 'not_found'
};

/**
 * Reads the tender pages of one platform product, on every host that runs it. Files are downloaded
 * through the listing, so a platform that needs the session it listed with can keep it.
 */
export type PlatformFetcher = {
    readonly platform: string;
    open(page: DocumentPage): Promise<PageListing>;
};
