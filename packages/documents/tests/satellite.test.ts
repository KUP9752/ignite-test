import { describe, expect, test } from 'bun:test';
import { parseSatelliteFiles } from '../src/fetchers/satellite';

// documents pages as the platforms served them in December 2026
const fixture = (name: string) => Bun.file(`${import.meta.dir}/fixtures/satellite/${name}`).text();

const dtvpPage = 'https://www.dtvp.de/Satellite/public/company/project/CXP4Y5P4DT4/de/documents;jsessionid=yWol_dY2GRiKXbBa1Q_9uYg-GzvtjKmghRtRRyNk.psat02?0';
const ruhrPage = 'https://www.vergabe.metropoleruhr.de/VMPSatellite/public/company/project/CXPSYYSD7GK/de/documents;jsessionid=mAEWS91BrvgyjmLSU6pF5FvycvJ49K1SQRTJdenX.skrzvmr01?0';

describe('parseSatelliteFiles', () => {
    test('lists each file once, without the all-files ZIP or the previews', async () => {
        const files = parseSatelliteFiles(await fixture('dtvp-documents.html'), dtvpPage);

        expect(files).toHaveLength(20);
        expect(files.some(({ path }) => path.startsWith('archive/') || path.startsWith('preview/'))).toBe(false);
    });

    test('decodes names and links to the file without the session', async () => {
        const files = parseSatelliteFiles(await fixture('dtvp-documents.html'), dtvpPage);

        expect(files[0]).toEqual({
            path: 'address/A-1_211_Bürgerhaus-Dach+Klempner_Aufforderung.pdf',
            url: 'https://www.dtvp.de/Satellite/public/company/project/CXP4Y5P4DT4/de/documents/address/A-1_211_B%25C3%25BCrgerhaus-Dach%252BKlempner_Aufforderung.pdf',
        });
    });

    test('reads a VMPSatellite page, where spaces in names come as +', async () => {
        const files = parseSatelliteFiles(await fixture('metropoleruhr-documents.html'), ruhrPage);

        expect(files).toHaveLength(20);
        expect(files).toContainEqual({
            path: 'address/Ausschließlich elektronische Angebotsabgabe.docx',
            url: 'https://www.vergabe.metropoleruhr.de/VMPSatellite/public/company/project/CXPSYYSD7GK/de/documents/address/Ausschlie%25C3%259Flich+elektronische+Angebotsabgabe.docx',
        });
    });

    test('finds no files on a page without any', () => {
        expect(parseSatelliteFiles('<html><a href="./documents">Dokumente</a></html>', dtvpPage)).toEqual([]);
    });
});
