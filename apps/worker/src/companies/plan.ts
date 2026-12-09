import { identifierKeys, partyKeys } from '@ignite/companies';
import type { PartyRole } from '@ignite/db';
import type { NormalizedNotice, NoticeParty } from '@ignite/sources';

export type Mention = { id: string; rawNoticeId: string; role: PartyRole; position: number; party: NoticeParty; keys: string[] };

/**
 * A notice's buyers and winners with the keys that match them to organisations. Some buyers fill in
 * their own identifier for the winner too, which would make the winner the buyer: a winner keeps
 * no identifier a buyer of the same notice has.
 */
export const noticeMentions = (rawNoticeId: string, notice: NormalizedNotice): Mention[] => {
    const buyerIdentifiers = new Set(notice.buyers.flatMap(buyer => identifierKeys(buyer.identifier)));

    return (['buyer', 'winner'] as const).flatMap(role =>
        (role === 'buyer' ? notice.buyers : notice.winners).map((party, position) => ({
            id: `${rawNoticeId}|${role}|${position}`,
            rawNoticeId,
            role,
            position,
            party,
            keys: partyKeys(party).filter(key => role === 'buyer' || !buyerIdentifiers.has(key)),
        })),
    );
};
