import { describe, expect, test } from 'bun:test';
import { organisationKind, partyKeys } from '../src';

describe('partyKeys', () => {
    test('an identifier and the name at its postcode', () => {
        expect(partyKeys({ name: 'Lutomsky GmbH', identifier: 'DE126711718', postCode: '34414' }))
            .toEqual(['vat:DE126711718', 'name:lutomsky gmbh|34414']);
    });

    test('a name without a postcode is a key of its own, so it never joins a namesake elsewhere', () => {
        expect(partyKeys({ name: 'Hansa Computer GmbH' })).toEqual(['name:hansa computer gmbh']);
    });

    test('a withheld name with no identifier has no key', () => {
        expect(partyKeys({ name: 'keine Angabe', identifier: '000' })).toEqual([]);
    });
});

describe('organisationKind', () => {
    test("a buyer's legal type, coded by TED or by eForms-DE", () => {
        expect(organisationKind({ name: 'Stadt Pulheim', legalType: 'la' })).toBe('authority');
        expect(organisationKind({ name: 'Bundesagentur für Arbeit', legalType: 'koerp-oer-bund' })).toBe('authority');
        expect(organisationKind({ name: 'Landeshauptstadt Erfurt', legalType: 'kommun-beh' })).toBe('authority');
        expect(organisationKind({ name: 'Stadtwerke Musterstadt GmbH', legalType: 'pub-undert-la' })).toBe('public-undertaking');
        expect(organisationKind({ name: 'Gasag Solution Plus GmbH', legalType: 'org-sub' })).toBe('private');
    });

    test('without a legal type, a company form in the name makes it private', () => {
        expect(organisationKind({ name: 'REMEX GmbH' })).toBe('private');
        expect(organisationKind({ name: 'Forstbetrieb Zacherl' })).toBe('unknown');
    });
});
