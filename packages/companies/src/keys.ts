import type { NoticeParty } from '@ignite/sources/adapter';
import { unique } from 'remeda';
import { identifierKeys } from './identifiers';
import { companyName } from './names';

/**
 * The keys that make two mentions one organisation: an identifier, or the name at one postcode.
 * Two companies can share a name in different towns, so a name alone is a key only for a mention
 * without a postcode, and then it finds other mentions without one.
 */
export const partyKeys = (party: NoticeParty): string[] => {
    const name = companyName(party.name);
    const postCode = party.postCode?.replace(/\s+/g, '').toUpperCase();
    const nameKey = name === '' ? [] : postCode ? [`name:${name}|${postCode}`] : [`name:${name}`];
    return unique([...identifierKeys(party.identifier), ...nameKey]);
};
