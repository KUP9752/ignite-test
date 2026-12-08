
// matches the rawNotice columns, so rows insert without conversion
export type RawNoticeInput = {
    source: string,
    externalId: string,
    publishedOn: Temporal.PlainDate,
    payload: Record<string, unknown>,
}

export interface SourceAdapter {
    readonly source: string;
    // earliest day worth loading
    readonly startDay: Temporal.PlainDate;
    fetchDay(day: Temporal.PlainDate): Promise<RawNoticeInput[]>;
}