import { describe, expect, test } from 'bun:test';
import { zipSync } from 'fflate';
import { readdirSync } from 'node:fs';
import { exportRequestUrl, noticesFromExport, oeffentlichevergabeAdapter } from '../../src/oeffentlichevergabe';
import { sourceAdapter } from '../../src/registry';

const fixtures = new URL('./fixtures/', import.meta.url);

// an export ZIP as the API sends it: one `<id>-<version>.xml` per notice
const exportZip = async (extra: Record<string, Uint8Array> = {}) => {
    const files: Record<string, Uint8Array> = { ...extra };
    for (const name of readdirSync(fixtures)) files[name] = await Bun.file(new URL(name, fixtures)).bytes();
    return zipSync(files);
};

const day = Temporal.PlainDate.from('2026-11-18');

describe('noticesFromExport', () => {
    test('one row per notice version, named as the export names its file', async () => {
        const rows = noticesFromExport(await exportZip(), day);

        expect(rows.map(row => row.externalId).sort()).toEqual(
            readdirSync(fixtures).map(name => name.replace(/\.xml$/, '')).sort(),
        );
        for (const row of rows) {
            expect(row.source).toBe('oeffentlichevergabe');
            expect(row.publishedOn.toString()).toBe('2026-11-18');
            expect(row.payload['notice-identifier']).toBe(row.externalId.replace(/-[^-]+$/, ''));
        }
    });

    test('files other than notices are skipped', async () => {
        const rows = noticesFromExport(await exportZip({ 'README.txt': new TextEncoder().encode('not a notice') }), day);

        expect(rows).toHaveLength(readdirSync(fixtures).length);
    });

    test('an empty export, as the API sends for a day without notices, gives no rows', () => {
        expect(noticesFromExport(zipSync({}), day)).toEqual([]);
    });
});

describe('oeffentlichevergabeAdapter', () => {
    test('is registered with the other sources', () => {
        expect(sourceAdapter('oeffentlichevergabe')).toBe(oeffentlichevergabeAdapter);
    });

    test('asks the API for one day of eForms notices', () => {
        expect(exportRequestUrl({ pubDay: day }).toString()).toBe(
            'https://oeffentlichevergabe.de/api/notice-exports?pubDay=2026-11-18&format=eforms.zip',
        );
        expect(exportRequestUrl({ pubMonth: Temporal.PlainYearMonth.from('2026-11') }, 'csv.zip').toString()).toBe(
            'https://oeffentlichevergabe.de/api/notice-exports?pubMonth=2026-11&format=csv.zip',
        );
    });
});
