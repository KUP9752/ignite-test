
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

export interface SourceAdapter {
    readonly source: string;
    // earliest day worth loading
    readonly startDay: Temporal.PlainDate;
    fetchDay(day: Temporal.PlainDate): Promise<RawNoticeInput[]>;
    // left out by sources whose notices don't link documents
    noticeDocuments?(payload: Record<string, unknown>): NoticeDocuments;
}