import { describe, expect, test } from 'bun:test';
import { parseNotice, type OeffentlichevergabeNotice } from '../../src/oeffentlichevergabe';

// real notices from the export, with exclusion grounds and contact details cut out
const fixture = (name: string) => Bun.file(new URL(`./fixtures/${name}`, import.meta.url)).text();

const fields = async (name: string) => {
    const xml = await fixture(name);
    const { eforms, ...rest } = parseNotice(xml);
    expect(eforms).toBe(xml);
    return rest;
};

describe('parseNotice', () => {
    test('an EU contract notice with two lots', async () => {
        expect(await fields('be3cd389-2aa7-4280-ab06-0db738530f08-01.xml')).toEqual({
            'notice-identifier': 'be3cd389-2aa7-4280-ab06-0db738530f08',
            'notice-version': '01',
            'procedure-identifier': 'b1000000-c0de-4000-a000-00d463344694',
            'internal-identifier-proc': '30-26',
            'legal-basis': '32014L0024',
            'form-type': 'competition',
            'notice-type': 'cn-standard',
            'notice-subtype': '16',
            'customization-id': 'eforms-de-2.1',
            'buyer-name': ['Stadt Schwentinental'],
            'title-proc': 'Hilfeleistungs-Löschgruppenfahrzeug HLF20 für die Stadt Schwentinental',
            'title-lot': [
                'Fahrgestell geeignet zur Darstellung eines HLF20',
                'Aufbau, geeignet zur Darstellung eines HLF20 und Zusammenführung aller Lose und Beladungen',
            ],
            'deadline-receipt-tender-date-lot': ['2026-12-17+01:00', '2026-12-17+01:00'],
            'deadline-receipt-tender-time-lot': ['08:55:00+01:00', '08:55:00+01:00'],
            'deadline-receipt-request-date-lot': [],
            'deadline-receipt-request-time-lot': [],
            // both lots point at the same page, kept once
            'document-url-lot': ['https://bi-medien.de/ausschreibungsdienste/ausschreibungen/D463344694'],
        } satisfies Omit<OeffentlichevergabeNotice, 'eforms'>);
    });

    test('a national notice with a deadline for requests to participate, not tenders', async () => {
        const notice = await fields('a67c2ced-bd0c-4315-bd67-86a9b2e2fd7e-01.xml');

        expect(notice['legal-basis']).toBe('other');
        expect(notice['notice-subtype']).toBe('E3');
        expect(notice['buyer-name']).toEqual(['Gasag Solution Plus GmbH']);
        expect(notice['deadline-receipt-tender-date-lot']).toEqual([]);
        expect(notice['deadline-receipt-request-date-lot']).toEqual(['2026-12-09+01:00']);
        expect(notice['deadline-receipt-request-time-lot']).toEqual(['18:00:00+01:00']);
    });

    test('a prior information notice has no procedure identifier', async () => {
        const notice = await fields('7fc3b1e3-6da2-4f34-b519-b7db388a4c03-01.xml');

        expect(notice['procedure-identifier']).toBeUndefined();
        expect(notice['notice-identifier']).toBe('7fc3b1e3-6da2-4f34-b519-b7db388a4c03');
        expect(notice['form-type']).toBe('planning');
        expect(notice['notice-type']).toBe('pin-only');
        expect(notice['internal-identifier-proc']).toBe('MfN-49-2026');
        expect(notice['title-lot']).toEqual(['Kauf einer Tape-Library-Technologie']);
        expect(notice['document-url-lot']).toEqual([]);
    });

    test('a national VOB/A notice in the slim eforms-sdk-0.1 format', async () => {
        expect(await fields('0c338d0a-b1f2-4742-93af-ddc77fcc6887-1.xml')).toMatchObject({
            'notice-identifier': '0c338d0a-b1f2-4742-93af-ddc77fcc6887',
            'notice-version': '1',
            'procedure-identifier': '2ec1e6a5-ac71-4434-8413-f1285812f17c',
            'internal-identifier-proc': 'NBB-2026-0470',
            'legal-basis': 'de-vob',
            'customization-id': 'eforms-sdk-0.1',
            'buyer-name': ['Amt für Immobilien- und Baumanagement Magdeburg, Zentraleinheit Vergabe'],
            'deadline-receipt-tender-date-lot': ['2027-01-13+01:00'],
            'deadline-receipt-tender-time-lot': ['10:00:00+01:00'],
            'document-url-lot': ['https://www.evergabe-online.de/tenderdetails.html?id=912575'],
        });
    });

    test('a slim national notice with other namespace prefixes and neither legal basis nor procedure', async () => {
        const notice = await fields('26092652-1.xml');

        expect(notice).toMatchObject({
            'notice-identifier': '26092652',
            'notice-version': '1',
            'form-type': 'competition',
            'notice-type': 'cn-standard',
            'customization-id': 'eforms-sdk-0.1',
            'buyer-name': ['BundesInnungskrankenkasse Gesundheit, kurz BIG direkt gesund'],
            'title-proc': 'Atlassian-Lizenzen',
            'deadline-receipt-tender-date-lot': ['2027-01-07+01:00'],
        });
        // an empty <ContractFolderID/> reads as no procedure
        expect(notice['procedure-identifier']).toBeUndefined();
        expect(notice['legal-basis']).toBeUndefined();
        expect(notice['notice-subtype']).toBeUndefined();
    });

    test('a URL keeps its query string, with &amp; decoded', () => {
        const xml = `<ContractNotice xmlns:cbc="c" xmlns:cac="a"><cbc:ID>n1</cbc:ID><cbc:VersionID>01</cbc:VersionID>
            <cac:ProcurementProjectLot><cac:TenderingTerms><cac:CallForTendersDocumentReference><cac:Attachment><cac:ExternalReference>
            <cbc:URI>https://www.had.de/NetServer/TenderingProcedureDetails?function=_Details&amp;TenderOID=54321</cbc:URI>
            </cac:ExternalReference></cac:Attachment></cac:CallForTendersDocumentReference></cac:TenderingTerms></cac:ProcurementProjectLot>
            </ContractNotice>`;

        expect(parseNotice(xml)['document-url-lot']).toEqual([
            'https://www.had.de/NetServer/TenderingProcedureDetails?function=_Details&TenderOID=54321',
        ]);
    });

    test('the file name fills in an identifier and version the XML lacks', () => {
        const notice = parseNotice('<ContractNotice><VersionID/></ContractNotice>', { id: 'from-file', version: '02' });

        expect(notice['notice-identifier']).toBe('from-file');
        expect(notice['notice-version']).toBe('02');
    });

    test('a notice with no identifier anywhere is refused', () => {
        expect(() => parseNotice('<ContractNotice></ContractNotice>')).toThrow('no notice identifier');
    });
});
