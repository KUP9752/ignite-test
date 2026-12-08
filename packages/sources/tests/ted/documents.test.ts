import { describe, expect, test } from 'bun:test';
import { tedNoticeDocuments } from '../../src/ted/documents';

// payload shapes as the TED search API returned them for German notices in November 2026
describe('tedNoticeDocuments', () => {
    test('a URL repeated for every lot is one ref', () => {
        const documents = tedNoticeDocuments({
            'document-url-lot': [
                'https://www.dtvp.de/Satellite/notice/CXP4DF4MVTN/documents',
                'https://www.dtvp.de/Satellite/notice/CXP4DF4MVTN/documents',
            ],
        });

        expect(documents.refs).toEqual([{ url: 'https://www.dtvp.de/Satellite/notice/CXP4DF4MVTN/documents', restricted: false }]);
    });

    test('a single value counts like a list of one', () => {
        expect(tedNoticeDocuments({ 'document-url-lot': 'https://www.subreport.de/E14864726' }).refs)
            .toEqual([{ url: 'https://www.subreport.de/E14864726', restricted: false }]);
    });

    test('a restricted URL is marked restricted', () => {
        const documents = tedNoticeDocuments({ 'document-restricted-url-lot': ['https://vergabe.bremen.de/restricted'] });

        expect(documents.refs).toEqual([{ url: 'https://vergabe.bremen.de/restricted', restricted: true }]);
    });

    test('a URL given both open and restricted is open', () => {
        const url = 'https://www.had.de/NetServer/x';

        expect(tedNoticeDocuments({ 'document-url-lot': [url], 'document-restricted-url-lot': [url] }).refs)
            .toEqual([{ url, restricted: false }]);
    });

    test('a notice without document fields has no refs and no change', () => {
        expect(tedNoticeDocuments({ 'publication-number': '756383-2026' })).toEqual({ refs: [], changed: false });
    });

    test('a change notice that changed the documents says so', () => {
        expect(tedNoticeDocuments({ 'change-procurement-documents': [true] }).changed).toBe(true);
        expect(tedNoticeDocuments({ 'change-procurement-documents': [true, true] }).changed).toBe(true);
    });

    test('a change notice that left the documents alone says so', () => {
        expect(tedNoticeDocuments({ 'change-procurement-documents': [false] }).changed).toBe(false);
    });

    test('values that are not text are skipped', () => {
        expect(tedNoticeDocuments({ 'document-url-lot': [null, 42, 'https://www.had.de/x'] }).refs)
            .toEqual([{ url: 'https://www.had.de/x', restricted: false }]);
    });
});
