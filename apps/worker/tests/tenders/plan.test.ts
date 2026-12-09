import { describe, expect, test } from 'bun:test';
import type { NormalizedNotice } from '@ignite/sources';
import { noticeKeys, planTenders, type StoredTenderKey } from '../../src/tenders/plan';

const empty: NormalizedNotice = { lotTitles: [], lotDescriptions: [], cpv: [], regions: [], buyers: [], winners: [] };

const procedure = '6b606b96-b004-4831-bc88-1dd44504330a';

describe('noticeKeys', () => {
    test('a TED notice and its copy on oeffentlichevergabe.de share their procedure and notice keys', () => {
        const notice = { ...empty, procedureIdentifier: procedure, noticeIdentifier: '57AAE853-EC26-44CD-88A3-7CD7F534F981' };

        const ted = noticeKeys({ rawNoticeId: 'r1', source: 'ted', notice });
        const national = noticeKeys({ rawNoticeId: 'r2', source: 'oeffentlichevergabe', notice });

        expect(ted).toEqual([`procedure:${procedure}`, 'notice:57aae853-ec26-44cd-88a3-7cd7f534f981', 'stored:r1']);
        expect(national.filter(key => ted.includes(key))).toHaveLength(2);
    });

    test("a platform's own notice number is kept to its source", () => {
        expect(noticeKeys({ rawNoticeId: 'r1', source: 'oeffentlichevergabe', notice: { ...empty, noticeIdentifier: '26092652' } }))
            .toEqual(['notice:oeffentlichevergabe:26092652', 'stored:r1']);
    });

    test("a tender's page on a known platform is a key; a generic page is not", () => {
        const keys = noticeKeys({
            rawNoticeId: 'r1',
            source: 'oeffentlichevergabe',
            notice: empty,
            documents: {
                refs: [
                    { url: 'https://www.dtvp.de/Satellite/notice/CXP4DF4MVTN/documents', restricted: false },
                    { url: 'https://www.stadt-beispiel.de/ausschreibungen', restricted: false },
                ],
                changed: false,
            },
        });

        expect(keys).toEqual(['page:satellite|dtvp.de|CXP4DF4MVTN', 'stored:r1']);
    });
});

const stored = (key: string, tenderId: string, createdAt: string): StoredTenderKey => ({
    key,
    tenderId,
    tenderCreatedAt: new Date(createdAt),
});

describe('planTenders', () => {
    test('notices sharing no key are tenders of their own', () => {
        const groups = planTenders([{ rawNoticeId: 'a', keys: ['stored:a'] }, { rawNoticeId: 'b', keys: ['stored:b'] }], []);

        expect(groups).toEqual([
            { rawNoticeIds: ['a'], keys: ['stored:a'], tenderId: undefined, mergedTenderIds: [] },
            { rawNoticeIds: ['b'], keys: ['stored:b'], tenderId: undefined, mergedTenderIds: [] },
        ]);
    });

    test('a contract notice and its award, through their procedure, are one new tender', () => {
        const [group, ...rest] = planTenders([
            { rawNoticeId: 'cn', keys: ['procedure:p', 'stored:cn'] },
            { rawNoticeId: 'can', keys: ['procedure:p', 'stored:can'] },
        ], []);

        expect(rest).toEqual([]);
        expect(group).toMatchObject({ rawNoticeIds: ['cn', 'can'], tenderId: undefined });
    });

    test('notices join through one another: A and C share nothing but B', () => {
        const groups = planTenders([
            { rawNoticeId: 'a', keys: ['procedure:p', 'stored:a'] },
            { rawNoticeId: 'c', keys: ['page:x', 'stored:c'] },
            { rawNoticeId: 'b', keys: ['procedure:p', 'page:x', 'stored:b'] },
        ], []);

        expect(groups).toHaveLength(1);
        expect(groups[0]!.rawNoticeIds).toEqual(['a', 'c', 'b']);
    });

    test('a notice joins the stored tender of its procedure', () => {
        const [group] = planTenders(
            [{ rawNoticeId: 'can', keys: ['procedure:p', 'stored:can'] }],
            [stored('procedure:p', 't1', '2026-11-01')],
        );

        expect(group).toMatchObject({ tenderId: 't1', mergedTenderIds: [] });
        expect(group!.keys).toEqual(['procedure:p', 'stored:can']);
    });

    test('a notice that links two stored tenders merges them into the older one', () => {
        const [group] = planTenders(
            [{ rawNoticeId: 'n', keys: ['procedure:p', 'page:x', 'stored:n'] }],
            [stored('page:x', 'newer', '2026-11-20'), stored('procedure:p', 'older', '2026-10-01')],
        );

        expect(group).toMatchObject({ tenderId: 'older', mergedTenderIds: ['newer'] });
    });

    test('a notice read again finds its tender through its stored key', () => {
        const [group] = planTenders(
            [{ rawNoticeId: 'n', keys: ['stored:n'] }],
            [stored('stored:n', 't1', '2026-11-01')],
        );

        expect(group!.tenderId).toBe('t1');
    });
});
