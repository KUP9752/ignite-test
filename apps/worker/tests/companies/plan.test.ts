import { describe, expect, test } from 'bun:test';
import type { NormalizedNotice } from '@ignite/sources';
import { noticeMentions } from '../../src/companies/plan';

const notice = (buyers: NormalizedNotice['buyers'], winners: NormalizedNotice['winners']): NormalizedNotice => ({
    lotTitles: [], lotDescriptions: [], cpv: [], regions: [], buyers, winners,
});

describe('noticeMentions', () => {
    test('every buyer and winner, with its role and place', () => {
        const mentions = noticeMentions('r1', notice(
            [{ name: 'Stadt Pulheim', postCode: '50259' }],
            [{ name: 'Lutomsky GmbH', identifier: 'DE126711718', postCode: '34414' }, { name: 'REMEX GmbH' }],
        ));

        expect(mentions.map(({ id, role, position, keys }) => ({ id, role, position, keys }))).toEqual([
            { id: 'r1|buyer|0', role: 'buyer', position: 0, keys: ['name:stadt pulheim|50259'] },
            { id: 'r1|winner|0', role: 'winner', position: 0, keys: ['vat:DE126711718', 'name:lutomsky gmbh|34414'] },
            { id: 'r1|winner|1', role: 'winner', position: 1, keys: ['name:remex gmbh'] },
        ]);
    });

    // as the Forstliche Versuchs- und Forschungsanstalt Baden-Württemberg did for ö:konzept GmbH on 2026-12-02
    test("a winner given its buyer's own identifier is matched by its name alone", () => {
        const [, winner] = noticeMentions('r1', notice(
            [{ name: 'Forstliche Versuchs- und Forschungsanstalt Baden-Württemberg', identifier: 'Leitweg-ID 08-A3168-55', postCode: '79100' }],
            [{ name: 'ö:konzept GmbH', identifier: '08-A3168-55', postCode: '79100' }],
        ));

        expect(winner!.keys).toEqual(['name:oe konzept gmbh|79100']);
    });
});
