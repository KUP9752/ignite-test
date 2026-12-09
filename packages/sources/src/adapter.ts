
// matches the rawNotice columns, so rows insert without conversion
export type RawNoticeInput = {
    source: string,
    externalId: string,
    publishedOn: Temporal.PlainDate,
    payload: Record<string, unknown>,
}

export type NoticeDocumentRef = {
    url: string;
    restricted: boolean;
};

export type NoticeDocuments = {
    refs: NoticeDocumentRef[];
    /** A change notice says the documents changed with it. */
    changed: boolean;
    /** When tenders or requests to take part are due, the latest across lots; the documents stop changing after it. */
    deadline?: Date;
};

/** An organisation as one notice names it, before it is matched to the organisations of other notices. */
export type NoticeParty = {
    name: string;
    /** As published: a VAT or register number, or a UUID that means nothing outside the notice */
    identifier?: string;
    /** BT-11 of a buyer, as TED or eForms-DE codes it */
    legalType?: string;
    /** BT-165 of a winner: micro, small, medium, large */
    size?: string;
    city?: string;
    postCode?: string;
    country?: string;
    website?: string;
};

export type Money = { amount: number; currency: string };

/** What every source's notice says, in one shape. Absent where the notice doesn't say it. */
export type NormalizedNotice = {
    /** BT-701, shared by the copies of one notice on TED and oeffentlichevergabe.de */
    noticeIdentifier?: string;
    /** BT-04, shared by every notice of one procedure, on every source */
    procedureIdentifier?: string;
    /** BT-22, the buyer's own reference */
    buyerReference?: string;
    noticeType?: string;
    procedureType?: string;
    contractNature?: string;
    title?: string;
    description?: string;
    lotTitles: string[];
    lotDescriptions: string[];
    /** eight digits, without the check digit */
    cpv: string[];
    /** NUTS codes of where the work is done */
    regions: string[];
    buyers: NoticeParty[];
    /** the organisations whose tenders won; on a modification notice, the contractor */
    winners: NoticeParty[];
    estimatedValue?: Money;
    awardedValue?: Money;
};

export interface SourceAdapter {
    readonly source: string;
    // earliest day worth loading
    readonly startDay: Temporal.PlainDate;
    fetchDay(day: Temporal.PlainDate): Promise<RawNoticeInput[]>;
    // left out by sources whose notices don't link documents
    noticeDocuments?(payload: Record<string, unknown>): NoticeDocuments;
    normalize(payload: Record<string, unknown>): NormalizedNotice;
}