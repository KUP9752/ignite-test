import { describe, expect, test } from 'bun:test';
import { planNoticeLinks } from '../../src/documents/plan';

const dtvp = 'https://www.dtvp.de/Satellite/notice/CXP4DF4MVTN/documents';

const notice = (externalId: string, refs: { url: string; restricted?: boolean }[], changed = false) => ({
    externalId,
    documents: { refs: refs.map(({ url, restricted = false }) => ({ url, restricted })), changed },
});

describe('planNoticeLinks', () => {
    test('a contract notice and its change notice share one page', () => {
        const plan = planNoticeLinks([notice('756383-2026', [{ url: dtvp }]), notice('801122-2026', [{ url: dtvp }], true)]);

        expect(plan.links).toHaveLength(1);
        expect(plan.noticeLinks.map(({ externalId, documentsChanged }) => ({ externalId, documentsChanged }))).toEqual([
            { externalId: '756383-2026', documentsChanged: false },
            { externalId: '801122-2026', documentsChanged: true },
        ]);
    });

    test('two spellings of one page link the notice once, with the first URL as published', () => {
        const plan = planNoticeLinks([
            notice('756383-2026', [{ url: dtvp }, { url: 'https://dtvp.de/Satellite/notice/CXP4DF4MVTN/documents' }]),
        ]);

        expect(plan.links).toHaveLength(1);
        expect(plan.noticeLinks).toHaveLength(1);
        expect(plan.noticeLinks[0]!.publishedUrl).toBe(dtvp);
    });

    test('a page is restricted only while every URL to it is', () => {
        const restrictedOnly = planNoticeLinks([notice('1', [{ url: dtvp, restricted: true }])]);
        const alsoOpen = planNoticeLinks([notice('1', [{ url: dtvp, restricted: true }]), notice('2', [{ url: dtvp }])]);

        expect(restrictedOnly.links[0]!.restricted).toBe(true);
        expect(alsoOpen.links[0]!.restricted).toBe(false);
        expect(alsoOpen.noticeLinks.map(({ restricted }) => restricted)).toEqual([true, false]);
    });

    test('a URL that is not a web address is skipped', () => {
        const plan = planNoticeLinks([notice('1', [{ url: 'mailto:vergabe@example.de' }, { url: dtvp }])]);

        expect(plan.skipped).toEqual(['mailto:vergabe@example.de']);
        expect(plan.links).toHaveLength(1);
    });

    test('notices without document links plan nothing', () => {
        expect(planNoticeLinks([notice('1', [])])).toEqual({ links: [], noticeLinks: [], skipped: [] });
    });
});
