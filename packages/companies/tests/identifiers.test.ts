import { describe, expect, test } from 'bun:test';
import { identifierKeys } from '../src';

// identifiers as German notices on TED and oeffentlichevergabe.de gave them on 2026-12-02
describe('identifierKeys', () => {
    test('a VAT number with a space or a per-tender suffix', () => {
        expect(identifierKeys('DE 320664823')).toEqual(['vat:DE320664823']);
        expect(identifierKeys('DE206934391_1')).toEqual(['vat:DE206934391']);
    });

    test('a foreign VAT number', () => {
        expect(identifierKeys('IT13467230960')).toEqual(['vat:IT13467230960']);
    });

    test('stand-ins are no key', () => {
        for (const standIn of ['DE0000000', 'DE000000000', '000', '---', 'keine Angabe', 'entfällt', '', undefined]) {
            expect(identifierKeys(standIn)).toEqual([]);
        }
    });

    test('a VAT number of the wrong length is a typo, not a key', () => {
        expect(identifierKeys('DE2354317441')).toEqual([]);
    });

    test('a register number with its court, written several ways', () => {
        expect(identifierKeys('HRB 83442 München')).toEqual(['register:HRB:83442:muenchen']);
        expect(identifierKeys('HRB217191 Osnabrück')).toEqual(['register:HRB:217191:osnabrueck']);
        expect(identifierKeys('HRB 725 438 Ulm')).toEqual(['register:HRB:725438:ulm']);
        expect(identifierKeys('AG Koblenz, HRB: 28486')).toEqual(['register:HRB:28486:koblenz']);
    });

    test("Berlin's court as B, Berlin or Charlottenburg is one court", () => {
        const charlottenburg = ['register:HRB:1234:charlottenburg'];
        expect(identifierKeys('HRB 1234 B')).toEqual(charlottenburg);
        expect(identifierKeys('HRB 1234 Berlin')).toEqual(charlottenburg);
        expect(identifierKeys('Amtsgericht Charlottenburg HRB 1234')).toEqual(charlottenburg);
    });

    test('a register number without its court is no key: every court counts from 1', () => {
        expect(identifierKeys('HRB33906')).toEqual([]);
    });

    test('a Leitweg-ID, also under its e-invoicing scheme number 0204', () => {
        expect(identifierKeys('Leitweg-ID: 11-2000036000-81')).toEqual(['leitweg:11-2000036000-81']);
        expect(identifierKeys('0204: 991-1405-10')).toEqual(['leitweg:991-1405-10']);
    });

    test("a buyer's own UUID for itself, as Deutsche Bahn gives one", () => {
        expect(identifierKeys('FB197F94-7578-4673-8A57-4642AE120532')).toEqual(['uuid:fb197f94-7578-4673-8a57-4642ae120532']);
    });

    test("Bavaria's reporting units and municipality keys", () => {
        expect(identifierKeys('Berichtseinheit-ID 00007414')).toEqual(['reporting-unit:7414']);
        expect(identifierKeys('Gemeindeschlüssel 08 3 15 047')).toEqual(['ags:08315047']);
    });
});
