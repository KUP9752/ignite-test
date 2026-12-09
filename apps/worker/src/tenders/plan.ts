import { linkKeyText, matchDocumentUrl, type DocumentLinkKey } from '@ignite/documents';
import type { NormalizedNotice, NoticeDocuments } from '@ignite/sources';
import { isDefined, unique } from 'remeda';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type NoticeToKey = {
    rawNoticeId: string;
    source: string;
    notice: NormalizedNotice;
    documents?: NoticeDocuments;
};

/**
 * The keys that make a notice one tender with others:
 * procedure, BT-04, which every notice of a procedure carries, on every source;
 * notice, BT-701, which the copies of a notice on several sources share, and its corrections keep;
 * page, the tender's page on a platform that names its tenders in its URLs (a generic URL can be
 * a buyer's list of all its tenders, so it is no key);
 * stored, the stored notice itself, so a notice that shares nothing still finds its tender again.
 * A UUID is the same procedure or notice anywhere; anything else is a platform's number, kept to its source.
 */
export const noticeKeys = ({ rawNoticeId, source, notice, documents }: NoticeToKey): string[] => {
    const identifier = (kind: string, value: string | undefined) =>
        !isDefined(value) ? [] : uuidPattern.test(value) ? [`${kind}:${value.toLowerCase()}`] : [`${kind}:${source}:${value}`];

    const pages = (documents?.refs ?? [])
        .map(({ url }) => matchDocumentUrl(url))
        .filter((key): key is DocumentLinkKey => isDefined(key) && key.platform !== 'generic')
        .map(key => `page:${linkKeyText(key)}`);

    return unique([
        ...identifier('procedure', notice.procedureIdentifier),
        ...identifier('notice', notice.noticeIdentifier),
        ...pages,
        `stored:${rawNoticeId}`,
    ]);
};

export type KeyedNotice = { rawNoticeId: string; keys: string[] };

export type StoredKey = { key: string; tenderId: string; tenderCreatedAt: Date };

export type TenderGroup = {
    rawNoticeIds: string[];
    keys: string[];
    /** The oldest stored tender the group shares a key with, or none for a new tender. */
    tenderId?: string;
    /** The other stored tenders it shares a key with: the group joins them up into tenderId. */
    mergedTenderIds: string[];
};

/**
 * Groups notices that share a key, directly or through other notices or stored tenders.
 * A group goes to the oldest tender among those it touches, so a tender keeps its id as notices join it.
 */
export const planTenders = (notices: readonly KeyedNotice[], storedKeys: readonly StoredKey[]): TenderGroup[] => {
    const parent = new Map<string, string>();
    const root = (node: string): string => {
        const next = parent.get(node);
        if (!isDefined(next) || next === node) return node;
        const found = root(next);
        parent.set(node, found);
        return found;
    };
    const join = (a: string, b: string) => {
        const [rootA, rootB] = [root(a), root(b)];
        if (rootA !== rootB) parent.set(rootA, rootB);
    };

    for (const { keys } of notices) for (const key of keys) join(keys[0]!, key);
    for (const { key, tenderId } of storedKeys) join(key, `tender:${tenderId}`);

    type Group = { rawNoticeIds: string[]; keys: Set<string>; tenders: Map<string, Date> };
    const groups = new Map<string, Group>();
    for (const { rawNoticeId, keys } of notices) {
        const groupRoot = root(keys[0]!);
        const group: Group = groups.get(groupRoot) ?? { rawNoticeIds: [], keys: new Set(), tenders: new Map() };
        group.rawNoticeIds.push(rawNoticeId);
        for (const key of keys) group.keys.add(key);
        groups.set(groupRoot, group);
    }
    for (const { key, tenderId, tenderCreatedAt } of storedKeys) {
        groups.get(root(key))?.tenders.set(tenderId, tenderCreatedAt);
    }

    return [...groups.values()].map(({ rawNoticeIds, keys, tenders }) => {
        const [oldest, ...others] = [...tenders.entries()]
            .sort(([idA, createdA], [idB, createdB]) => createdA.getTime() - createdB.getTime() || idA.localeCompare(idB))
            .map(([tenderId]) => tenderId);
        return { rawNoticeIds, keys: [...keys], tenderId: oldest, mergedTenderIds: others };
    });
};
