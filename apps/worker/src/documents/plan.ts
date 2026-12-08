import { linkKeyText, matchDocumentUrl, type DocumentLinkKey } from '@ignite/documents';
import type { NoticeDocuments } from '@ignite/sources';
import { isNullish } from 'remeda';

export type NoticeWithDocuments = { externalId: string; documents: NoticeDocuments };

export type PlannedLink = DocumentLinkKey & { restricted: boolean };

export type PlannedNoticeLink = {
    externalId: string;
    linkKey: string;
    publishedUrl: string;
    restricted: boolean;
    documentsChanged: boolean;
};

export type LinkPlan = {
    links: PlannedLink[];
    noticeLinks: PlannedNoticeLink[];
    /** Document URLs that aren't web addresses. */
    skipped: string[];
};

/**
 * Two URLs can be one page, as an open and a restricted link to one tender: the page and the
 * notice's link to it are kept once, and are restricted only when every URL to them is.
 */
export const planNoticeLinks = (notices: readonly NoticeWithDocuments[]): LinkPlan => {
    const links = new Map<string, PlannedLink>();
    const noticeLinks = new Map<string, PlannedNoticeLink>();
    const skipped: string[] = [];

    for (const { externalId, documents } of notices) {
        for (const { url, restricted } of documents.refs) {
            const key = matchDocumentUrl(url);
            if (isNullish(key)) {
                skipped.push(url);
                continue;
            }

            const linkKey = linkKeyText(key);
            const link = links.get(linkKey);
            links.set(linkKey, { ...(link ?? key), restricted: (link?.restricted ?? true) && restricted });

            const pairKey = `${externalId}\n${linkKey}`;
            const pair = noticeLinks.get(pairKey);
            noticeLinks.set(pairKey, {
                externalId,
                linkKey,
                publishedUrl: pair?.publishedUrl ?? url,
                restricted: (pair?.restricted ?? true) && restricted,
                documentsChanged: documents.changed,
            });
        }
    }

    return { links: [...links.values()], noticeLinks: [...noticeLinks.values()], skipped };
};
