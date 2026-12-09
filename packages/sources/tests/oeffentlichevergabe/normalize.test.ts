import { describe, expect, test } from 'bun:test';
import { normalizeOeffentlichevergabeNotice } from '../../src/oeffentlichevergabe/normalize';
import { parseNotice } from '../../src/oeffentlichevergabe/notice';
import { normalizeTedNotice } from '../../src/ted/normalize';

const normalize = async (name: string) =>
    normalizeOeffentlichevergabeNotice(parseNotice(await Bun.file(new URL(`./fixtures/${name}`, import.meta.url)).text()));

const tedNotices: Record<string, Record<string, unknown>> = await Bun.file(
    new URL('../ted/fixtures/notices.json', import.meta.url),
).json();

describe('normalizeOeffentlichevergabeNotice', () => {
    test('a notice on both sources normalizes the same; only this source has the buyer reference', async () => {
        const { buyerReference, ...notice } = await normalize('57aae853-ec26-44cd-88a3-7cd7f534f981-01.xml');

        expect(buyerReference).toBe('26FEI85912');
        expect(notice).toEqual(normalizeTedNotice(tedNotices['835303-2026']!));
    });

    test('the winners of the lot results that chose one, with size and VAT number', async () => {
        const notice = await normalize('8fa5e553-9f3e-44ff-9bcc-0a844e9b63cf-01.xml');

        expect(notice.winners).toEqual([
            { name: 'SBB Studienakademie gGmbH', identifier: 'DE206934391_1', size: 'medium', city: 'Berlin', postCode: '12489', country: 'DEU' },
            { name: 'SBH Nordost GmbH', identifier: 'DE212798426_2', size: 'large', city: 'Hannover', postCode: '30165', country: 'DEU' },
        ]);
    });

    test('a buyer keeps its eForms-DE legal type, which TED codes differently', async () => {
        const [buyer] = (await normalize('8fa5e553-9f3e-44ff-9bcc-0a844e9b63cf-01.xml')).buyers;

        expect(buyer?.legalType).toBe('koerp-oer-bund');
        expect(normalizeTedNotice(tedNotices['835866-2026']!).buyers[0]?.legalType).toBe('body-pl-cga');
    });

    test('a private company that issues a tender', async () => {
        expect((await normalize('a67c2ced-bd0c-4315-bd67-86a9b2e2fd7e-01.xml')).buyers).toEqual([{
            name: 'Gasag Solution Plus GmbH',
            identifier: 'DE255876818',
            legalType: 'org-sub',
            city: 'Berlin',
            postCode: '101829',
            country: 'DEU',
            website: 'www.gasag-solution.de',
        }]);
    });

    test('"somewhere in Germany" (DEZZZ) is no region', async () => {
        expect((await normalize('8fa5e553-9f3e-44ff-9bcc-0a844e9b63cf-01.xml')).regions).toEqual(['DE300', 'DE405']);
    });

    test('a national notice names its winner and buyer in place', async () => {
        const notice = await normalize('7cee6f0d-802d-4c37-8b69-472ea3f6dd6c-1.xml');

        expect(notice.winners).toEqual([{ name: 'Hansa Computer GmbH' }]);
        expect(notice.buyers).toEqual([{
            name: 'Thüringer Institut für Lehrerfortbildung, Lehrplanentwicklung und Medien',
            city: 'Bad Berka',
            postCode: '99438',
            country: 'DEU',
        }]);
    });

    test('a national notice gives CPV divisions, read as eight digits', async () => {
        expect((await normalize('0c338d0a-b1f2-4742-93af-ddc77fcc6887-1.xml')).cpv)
            .toEqual(['45000000', '43000000', '44000000', '71000000']);
    });

    test('a national notice from a platform has a platform number and no procedure identifier', async () => {
        const notice = await normalize('26092652-1.xml');

        expect(notice.noticeIdentifier).toBe('26092652');
        expect(notice).not.toHaveProperty('procedureIdentifier');
        expect(notice.title).toBe('Atlassian-Lizenzen');
    });

    test('an estimated value in a contract notice', async () => {
        expect((await normalize('a67c2ced-bd0c-4315-bd67-86a9b2e2fd7e-01.xml')).estimatedValue)
            .toEqual({ amount: 2000000, currency: 'EUR' });
    });
});
