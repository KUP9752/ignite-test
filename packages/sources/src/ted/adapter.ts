import { isEmpty, isNullish } from "remeda";
import type { RawNoticeInput, SourceAdapter } from "../adapter";
import type { TedField } from ".";
import { tedClient } from "./client";
import { tedNoticeDocuments } from "./documents";
import { normalizeTedNotice } from "./normalize";

const tedFields: TedField[] = [
    'publication-number',
    'publication-date',
    'notice-type',
    // BT-701 and BT-04: the same UUIDs oeffentlichevergabe.de gives a German notice and its procedure
    'notice-identifier',
    'procedure-identifier',
    'buyer-name',
    'winner-name',
    'document-url-lot',
    'document-restricted-url-lot',
    'change-procurement-documents',
    // not read yet, but loaded days aren't fetched again: a field left out of the backfill stays missing
    'deadline-receipt-tender-date-lot',
    'deadline-receipt-tender-time-lot',
    'deadline-receipt-request-date-lot',
    'deadline-receipt-request-time-lot',
    'classification-cpv',
    'title-proc',
    'title-lot',
    'description-proc',
    'description-lot',
    'contract-nature-main-proc',
    'procedure-type',
    'place-of-performance-subdiv-lot',
    // each per organisation, in the same order; an organisation without the field is left out, not left empty
    'buyer-identifier',
    'buyer-legal-type',
    'buyer-city',
    'buyer-post-code',
    'buyer-country',
    'buyer-country-sub',
    'buyer-internet-address',
    'winner-identifier',
    'winner-city',
    'winner-post-code',
    'winner-country',
    'winner-size',
    'winner-internet-address',
    'winner-decision-date',
    'organisation-name-tenderer',
    'organisation-identifier-tenderer',
    'organisation-city-tenderer',
    'organisation-post-code-tenderer',
    'organisation-country-tenderer',
    'estimated-value-proc',
    'estimated-value-cur-proc',
    'result-value-notice',
    'result-value-cur-notice',
    'result-value-lot',
    'result-value-cur-lot',
]

// TED caps a page at 250 notices and at 10000 fields across them, counting one field more per notice than asked for
const pageLimit = Math.min(250, Math.floor(10_000 / (tedFields.length + 1)));

export const tedAdapter: SourceAdapter = {
    source: 'ted',
    startDay: Temporal.PlainDate.from('2023-10-25'),
    noticeDocuments: tedNoticeDocuments,
    normalize: normalizeTedNotice,
    fetchDay: async (day: Temporal.PlainDate) => {
        const rows: RawNoticeInput[] = [];
        let token: string | undefined;
        do {
            const queryDate = day.toString().replaceAll('-', '');

            const { data, error } = await tedClient.notices.search({
                body: {
                    query: `buyer-country=DEU AND publication-date=${queryDate}`,
                    fields: tedFields,
                    limit: pageLimit,
                    paginationMode: "ITERATION", // used with toke to iterate the pages of results
                    iterationNextToken: token, // empty on first call with iteration!
                }
            })

            if (!isNullish(error)) {
                throw new Error(`TED search failed: ${JSON.stringify(error, null , 2)}`) 
            }

            const notices = data?.notices ?? [];

            // TED's last iteration page is empty; break (not return) so the rows collected so far are returned
            if (isEmpty(notices)) break;

            
            for (const notice of notices) {
                rows.push({
                    source: 'ted',
                    externalId: notice["publication-number"]!, // must exist!
                    publishedOn: day,
                    payload: notice,
                })
            }

            token = data?.iterationNextToken;

        } while (!isNullish(token))
        
        return rows;
        
    }

}