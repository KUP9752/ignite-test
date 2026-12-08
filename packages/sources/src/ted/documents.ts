import { isNullish, isString } from 'remeda';
import type { NoticeDocuments } from '../adapter';

// TED gives a field as one value or as a list, one per lot
const values = (value: unknown): unknown[] => (isNullish(value) ? [] : Array.isArray(value) ? value : [value]);

const urls = (value: unknown) => new Set(values(value).filter(isString));

/**
 * BT-15 (document-url-lot) is the open documents, BT-615 (document-restricted-url-lot) the restricted
 * ones; a URL in both is open. BT-718 (change-procurement-documents) is set on change notices.
 */
export const tedNoticeDocuments = (payload: Record<string, unknown>): NoticeDocuments => {
    const open = urls(payload['document-url-lot']);
    const restricted = urls(payload['document-restricted-url-lot']).difference(open);

    return {
        refs: [
            ...[...open].map(url => ({ url, restricted: false })),
            ...[...restricted].map(url => ({ url, restricted: true })),
        ],
        changed: values(payload['change-procurement-documents']).some(flag => flag === true || flag === 'true'),
    };
};
