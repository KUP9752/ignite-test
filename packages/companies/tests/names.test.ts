import { describe, expect, test } from 'bun:test';
import { companyName, hasCompanyForm } from '../src';

describe('companyName', () => {
    test('departments and branches after the legal form are the company', () => {
        expect(companyName('DB InfraGO AG – Geschäftsbereich Fahrweg (Bukr 16)')).toBe('db infrago ag');
        expect(companyName('Die Autobahn GmbH des Bundes | NL Westfalen | AS Osnabrück')).toBe('die autobahn gmbh');
        expect(companyName('KPMG AG Wirtschaftsprüfungsgesellschaft')).toBe('kpmg ag');
    });

    test('a GmbH & Co. KG is not its GmbH', () => {
        expect(companyName('W. Markgraf GmbH & Co. KG - Bauunternehmung')).toBe('w markgraf gmbh & co kg');
        expect(companyName('W. Markgraf GmbH')).toBe('w markgraf gmbh');
    });

    test('spellings of one name read the same', () => {
        expect(companyName('Ed. Züblin Aktiengesellschaft')).toBe('ed zueblin ag');
        expect(companyName('ED. ZÜBLIN AG')).toBe('ed zueblin ag');
        expect(companyName('C. H. Maack GmbH &amp; Co. KG')).toBe(companyName('C.H. Maack GmbH & Co KG'));
        expect(companyName('Fraunhofer-Gesellschaft e. V.')).toBe('fraunhofer gesellschaft ev');
        expect(companyName('Krätschmer Gebäudereinigung + DL-GmbH')).toBe('kraetschmer gebaeudereinigung & dl gmbh');
    });

    test('a name cut off at 35 characters keeps its GmbH', () => {
        expect(companyName('ILF Consulting Engineers Germany Gm')).toBe(companyName('ILF Consulting Engineers Germany GmbH'));
    });

    test('a legal form at the start is part of the name', () => {
        expect(companyName('AG Bau Nord GmbH')).toBe('ag bau nord gmbh');
    });

    test('a name withheld is no name', () => {
        expect(companyName('Siehe im Feld "Allgemeine Informationen"')).toBe('');
        expect(companyName('Keine Angabe')).toBe('');
    });

    test('a public body keeps its whole name', () => {
        expect(companyName('Stadt Pulheim')).toBe('stadt pulheim');
        expect(hasCompanyForm('Stadt Pulheim')).toBe(false);
        expect(hasCompanyForm('Lutomsky GmbH')).toBe(true);
    });
});
