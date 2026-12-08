import { describe, expect, test } from 'bun:test';
import { linkKeyText, matchDocumentUrl, normalizeUrl } from '../src/match';

// document URLs as German TED notices gave them in November 2026
describe('matchDocumentUrl', () => {
    test.each([
        ['https://www.dtvp.de/Satellite/notice/CXP4DF4MVTN/documents', 'satellite', 'dtvp.de', 'CXP4DF4MVTN'],
        ['https://www.evergabe.nrw.de/VMPSatellite/notice/CXS7YDWYT17Q1KZ9/documents', 'satellite', 'evergabe.nrw.de', 'CXS7YDWYT17Q1KZ9'],
        ['https://www.dtvp.de/Satellite/public/company/project/CXP4DF4MVTN/de/documents', 'satellite', 'dtvp.de', 'CXP4DF4MVTN'],
        [
            'https://vergabe.autobahn.de/NetServer/TenderingProcedureDetails?function=_Details&TenderOID=54321-Tender-1a17df33867-74bdc543590cf7af',
            'netserver', 'vergabe.autobahn.de', '54321-Tender-1a17df33867-74bdc543590cf7af',
        ],
        [
            'https://vergabe.landbw.de/NetServer/PublicationControllerServlet?function=Detail&TWOID=54321-Tender-19ff6891eff-10b616b9e34772ef',
            'netserver', 'vergabe.landbw.de', '54321-Tender-19ff6891eff-10b616b9e34772ef',
        ],
        [
            'https://www.vergabe24.de/vergabeunterlagen/54321-Tender-1a0e722694f-61cc499e2ece069b',
            'netserver', 'vergabe24.de', '54321-Tender-1a0e722694f-61cc499e2ece069b',
        ],
        [
            'https://bieterportal.noncd.db.de/evergabe.bieter/api/supplier/external/deeplink/subproject/1bed5155-7ccf-4695-be53-6834a041ad69',
            'deeplink', 'bieterportal.noncd.db.de', '1bed5155-7ccf-4695-be53-6834a041ad69',
        ],
        ['https://www.subreport.de/E14864726', 'subreport', 'subreport.de', 'E14864726'],
        ['https://www.evergabe-online.de/tenderdocuments.html?id=903011', 'evergabe-online', 'evergabe-online.de', '903011'],
        [
            'https://www.meinauftrag.rib.de/public/DetailsByPlatformIdAndTenderId/platformId/1/tenderId/305480',
            'rib', 'meinauftrag.rib.de', '1/305480',
        ],
    ])('%s is %s on %s', (raw, platform, host, tenderKey) => {
        expect(matchDocumentUrl(raw)).toMatchObject({ platform, host, tenderKey });
    });

    test('a URL no platform claims is generic, keyed by the whole URL', () => {
        const raw = 'https://plattform.aumass.de/Veroeffentlichung/av28c95c-eu';

        expect(matchDocumentUrl(raw)).toEqual({ platform: 'generic', host: 'plattform.aumass.de', tenderKey: raw, url: raw });
    });

    test('a NetServer URL with a dangling & is the same page as without', () => {
        const withAmp = matchDocumentUrl('https://vergabeplattform.stadt-koeln.de/NetServer/TenderingProcedureDetails?function=_Details&TenderOID=54321-Tender-19f6e7b2d75-62a0188a7e2b6b21&');
        const without = matchDocumentUrl('https://vergabeplattform.stadt-koeln.de/NetServer/TenderingProcedureDetails?function=_Details&TenderOID=54321-Tender-19f6e7b2d75-62a0188a7e2b6b21');

        expect(linkKeyText(withAmp!)).toBe(linkKeyText(without!));
        expect(withAmp!.url).toBe(without!.url);
    });

    test('www. and no www. are one page', () => {
        expect(linkKeyText(matchDocumentUrl('https://www.dtvp.de/Satellite/notice/CXP4DF4MVTN/documents')!))
            .toBe(linkKeyText(matchDocumentUrl('https://dtvp.de/Satellite/notice/CXP4DF4MVTN/documents')!));
    });

    test('a subreport page that is not a tender is generic', () => {
        expect(matchDocumentUrl('https://www.subreport.de/E14864726/extra')?.platform).toBe('generic');
    });

    test('evergabe-online without an id is generic', () => {
        expect(matchDocumentUrl('https://www.evergabe-online.de/start.html')?.platform).toBe('generic');
    });
});

describe('normalizeUrl', () => {
    test('a bare host gets https', () => {
        expect(normalizeUrl('www.bsr.de')?.href).toBe('https://www.bsr.de/');
    });

    test('a bare host with a port gets https', () => {
        expect(normalizeUrl('www.bsr.de:8080/ausschreibungen')?.href).toBe('https://www.bsr.de:8080/ausschreibungen');
    });

    test('surrounding spaces are dropped', () => {
        expect(normalizeUrl('  https://www.had.de/x  ')?.href).toBe('https://www.had.de/x');
    });

    test('the fragment is dropped', () => {
        expect(normalizeUrl('https://www.subreport-elvis.de/browse.html#ELVISID:E14864726')?.href)
            .toBe('https://www.subreport-elvis.de/browse.html');
    });

    test('a dangling ? is dropped', () => {
        expect(normalizeUrl('https://example.de/a?')?.href).toBe('https://example.de/a');
    });

    test('text that is no web address gives undefined', () => {
        expect(normalizeUrl('')).toBeUndefined();
        expect(normalizeUrl('siehe Vergabeunterlagen')).toBeUndefined();
        expect(normalizeUrl('mailto:vergabe@example.de')).toBeUndefined();
        expect(normalizeUrl('ftp://example.de/file.pdf')).toBeUndefined();
    });
});
