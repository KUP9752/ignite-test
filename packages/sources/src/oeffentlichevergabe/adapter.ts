import { unzipSync } from 'fflate';
import type { RawNoticeInput, SourceAdapter } from '../adapter';
import { fetchExport } from './client';
import { normalizeOeffentlichevergabeNotice } from './normalize';
import { parseNotice } from './notice';

export const oeffentlichevergabeSource = 'oeffentlichevergabe';

// export files are named `<notice id>-<version>.xml`; the id itself may contain dashes (a UUID)
const exportFileName = /^(?<id>.+)-(?<version>[^-]+)\.xml$/;

const decoder = new TextDecoder();

/** The notices in one day's eForms export ZIP, one row per notice version. */
export const noticesFromExport = (zip: Uint8Array, day: Temporal.PlainDate): RawNoticeInput[] => {
    const files = unzipSync(zip, { filter: file => file.name.endsWith('.xml') });

    return Object.entries(files).map(([name, bytes]) => {
        const fileId = exportFileName.exec(name)?.groups;
        const notice = parseNotice(
            decoder.decode(bytes),
            fileId ? { id: fileId.id!, version: fileId.version! } : undefined,
        );

        return {
            source: oeffentlichevergabeSource,
            // the export's own file name: corrections are new versions of the same notice id
            externalId: `${notice['notice-identifier']}-${notice['notice-version']}`,
            publishedOn: day,
            payload: notice,
        };
    });
};

/**
 * Germany's national notice service (Datenservice Öffentlicher Einkauf). It carries every notice
 * German platforms send for TED, under the same notice and procedure identifiers, and also
 * national notices below the EU thresholds (VOB/A, VOL/A, UVgO) that never reach TED.
 */
export const oeffentlichevergabeAdapter: SourceAdapter = {
    source: oeffentlichevergabeSource,
    // probed 2026-12-08: the API refuses days before 2022-12-01, days up to 2022-12-11 are empty, and
    // 2022-12-12 is a one-off import of 114,354 older notices (157 MB zipped, 632 MB of XML), too large
    // for one fetch-day job to hold or insert at once. 2022-12-13 is the first ordinary day (~1 MB)
    startDay: Temporal.PlainDate.from('2022-12-13'),
    normalize: normalizeOeffentlichevergabeNotice,
    fetchDay: async (day: Temporal.PlainDate) => {
        // the eForms export, not OCDS: OCDS is converted from it and leaves out the legal basis and
        // most of the notice (a 139 KB notice comes out as 9 KB); the version survives only in a URL
        const response = await fetchExport({ pubDay: day }, 'eforms.zip');
        return noticesFromExport(new Uint8Array(await response.arrayBuffer()), day);
    },
};
