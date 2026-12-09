// the Bekanntmachungsservice open data API: https://oeffentlichevergabe.de/documentation/api/opendata
// no auth; one ZIP per request, one file per notice version for the eForms and OCDS formats
export const exportUrl = 'https://oeffentlichevergabe.de/api/notice-exports';

export type ExportFormat = 'eforms.zip' | 'ocds.zip' | 'csv.zip';

/** One day, or one month as YYYY-MM; both are counted in Europe/Berlin time by the API. */
export type ExportPeriod = { pubDay: Temporal.PlainDate } | { pubMonth: Temporal.PlainYearMonth };

export const exportRequestUrl = (period: ExportPeriod, format: ExportFormat = 'eforms.zip') => {
    const url = new URL(exportUrl);
    if ('pubDay' in period) url.searchParams.set('pubDay', period.pubDay.toString());
    else url.searchParams.set('pubMonth', period.pubMonth.toString());
    url.searchParams.set('format', format);
    return url;
};

// a day is a few MB; a month is about 100 MB and is only fetched by scripts
const requestTimeoutMs = 5 * 60_000;

/**
 * Fetches the export of a day or month. Throws on any status but 200, with the API's message:
 * it answers 400 for a day in the future or before 2022-12-01.
 */
export const fetchExport = async (period: ExportPeriod, format: ExportFormat = 'eforms.zip') => {
    const url = exportRequestUrl(period, format);
    const response = await fetch(url, { signal: AbortSignal.timeout(requestTimeoutMs) });

    if (!response.ok) {
        throw new Error(`oeffentlichevergabe export ${url.search} failed: ${response.status} ${await response.text()}`);
    }

    return response;
};
