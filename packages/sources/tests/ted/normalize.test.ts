import { describe, expect, test } from 'bun:test';
import { normalizeTedNotice } from '../../src/ted/normalize';

// German notices as the TED search API returned them on 2026-12-02, links left out
const notices: Record<string, Record<string, unknown>> = await Bun.file(
    new URL('./fixtures/notices.json', import.meta.url),
).json();

const normalize = (publicationNumber: string) => normalizeTedNotice(notices[publicationNumber]!);

describe('normalizeTedNotice', () => {
    test('an award with four winners of one framework lot and two buyers', () => {
        const notice = normalize('835303-2026');

        expect(notice).toMatchObject({
            noticeIdentifier: '57aae853-ec26-44cd-88a3-7cd7f534f981',
            procedureIdentifier: '6b606b96-b004-4831-bc88-1dd44504330a',
            noticeType: 'can-standard',
            procedureType: 'neg-w-call',
            contractNature: 'services',
            title: '2.SBSS München, Rahmenvertrag Entsorgungsleistungen 2027 bis 2030',
            cpv: ['90500000'],
            regions: ['DE212'],
            awardedValue: { amount: 20287835, currency: 'EUR' },
        });
        expect(notice.buyers.map(buyer => buyer.name)).toEqual([
            'DB InfraGO AG – Geschäftsbereich Fahrweg (Bukr 16)',
            'DB InfraGO AG – Geschäftsbereich Personenbahnhöfe (Bukr 11)',
        ]);
        expect(notice.winners).toContainEqual({
            name: 'BLUES Bayuwarische Logistik Umwelt - Entsorgungs Systeme GmbH',
            identifier: '9191435d-c80f-4a65-ab6a-7a541d4abc2e',
            city: 'München',
            postCode: '81829',
            country: 'DEU',
            size: 'medium',
        });
        expect(notice.winners).toHaveLength(4);
    });

    test('a winner named once per lot it won is one winner, with its own identifier and address', () => {
        const { winners } = normalize('835516-2026');

        expect(winners).toHaveLength(5);
        expect(winners).toContainEqual({
            name: 'Tom Kampfmittelbeseitigung GmbH',
            identifier: 'HRB217191 Osnabrück',
            city: 'Bad Bentheim',
            postCode: '48455',
            country: 'DEU',
            size: 'medium',
        });
    });

    test('a buyer keeps its legal type and VAT number', () => {
        expect(normalize('835866-2026').buyers).toEqual([{
            name: 'Bundesagentur für Arbeit, Regionales Einkaufszentrum BB/SAT',
            identifier: 'DE811458858',
            legalType: 'body-pl-cga',
            city: 'Berlin',
            postCode: '10969',
            country: 'DEU',
            website: 'http://www.arbeitsagentur.de',
        }]);
    });

    test('a value of -3 or 1 EUR stands for one the buyer keeps to itself', () => {
        expect(normalize('835866-2026').awardedValue).toBeUndefined();
        expect(normalize('835453-2026').estimatedValue).toBeUndefined();
    });

    test('lot titles repeated for every lot are kept once', () => {
        expect(normalize('835866-2026').lotTitles).toEqual(['901-26-16k-78177']);
    });

    test('a contract notice has lots and regions but no winners', () => {
        const notice = normalize('835453-2026');

        expect(notice.lotTitles).toEqual(['Köln, Bonn, Aachen', 'Düsseldorf, Dortmund']);
        expect(notice.regions).toEqual(['DEA23', 'DEA22', 'DEA2D', 'DEA11', 'DEA52']);
        expect(notice.winners).toEqual([]);
    });

    test('a modification notice has no winner-name: its tenderer is the contractor', () => {
        expect(normalize('835280-2026').winners.map(winner => winner.name)).toEqual([
            'BIEGE Knoten Stadion 2. Baustufe - Bauüberwachung c/o DB Engineering & Consulting GmbH',
        ]);
    });

    test('a prior information notice has no procedure identifier', () => {
        const notice = normalize('835535-2026');

        expect(notice.noticeType).toBe('pin-only');
        expect(notice).not.toHaveProperty('procedureIdentifier');
    });

    test('a field whose list is shorter than the names is dropped, not shifted onto the wrong party', () => {
        const [first, second] = normalizeTedNotice({
            'buyer-name': { deu: ['Stadt A', 'Stadt B'] },
            'buyer-city': ['Bonn'],
            'buyer-post-code': ['53111', '50667'],
        }).buyers;

        expect(first).toEqual({ name: 'Stadt A', postCode: '53111' });
        expect(second).toEqual({ name: 'Stadt B', postCode: '50667' });
    });

    test('text in another language when there is no German', () => {
        expect(normalizeTedNotice({ 'title-proc': { eng: 'Road works' } }).title).toBe('Road works');
    });

    test('lot values add up when the notice gives no total', () => {
        expect(normalizeTedNotice({
            'result-value-lot': ['1000', '2500.5'],
            'result-value-cur-lot': ['EUR', 'EUR'],
        }).awardedValue).toEqual({ amount: 3500.5, currency: 'EUR' });
    });
});
