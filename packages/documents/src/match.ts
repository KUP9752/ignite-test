import { isNullish } from 'remeda';

export type DocumentLinkKey = {
    platform: string;
    /** Without a leading www., so both spellings are one page. */
    host: string;
    /** The platform's id for the tender; on the generic platform, the whole URL. */
    tenderKey: string;
    url: string;
};

type PlatformMatcher = {
    readonly platform: string;
    tenderKey(url: URL): string | undefined;
};

const firstGroup = (pattern: RegExp, text: string) => pattern.exec(text)?.[1];

const onDomain = (url: URL, domain: string) => url.hostname === domain || url.hostname.endsWith(`.${domain}`);

/**
 * Most German platforms run one of a few products under their own names, so one matcher covers many hosts.
 * Tried in order; a URL none of them claims goes to the generic platform.
 */
export const platformMatchers: readonly PlatformMatcher[] = [
    {
        // DTVP, evergabe.nrw, Niedersachsen, Brandenburg, Metropole Ruhr, …
        platform: 'satellite',
        tenderKey: url =>
            firstGroup(/\/(?:VMP)?Satellite\/(?:notice|public\/company\/project)\/(CX[0-9A-Z]+)/i, url.pathname),
    },
    {
        // Autobahn, HAD, Berlin, Bremen, Sachsen, …; vergabe24 has the same tender OID in its path
        platform: 'netserver',
        tenderKey: url => firstGroup(/(54321-Tender-[0-9a-f]+-[0-9a-f]+)/i, url.pathname + url.search),
    },
    {
        // Deutsche eVergabe, Deutsche Bahn, Hamburg
        platform: 'deeplink',
        tenderKey: url => firstGroup(/\/deeplink\/subproject\/([0-9a-f-]{36})(?:\/|$)/i, url.pathname),
    },
    {
        platform: 'subreport',
        tenderKey: url => (onDomain(url, 'subreport.de') ? firstGroup(/^\/(E\d+)\/?$/, url.pathname) : undefined),
    },
    {
        platform: 'evergabe-online',
        tenderKey: url => (onDomain(url, 'evergabe-online.de') ? url.searchParams.get('id') ?? undefined : undefined),
    },
    {
        platform: 'rib',
        tenderKey: url => {
            const match = /\/platformId\/(\d+)\/tenderId\/(\d+)/.exec(url.pathname);
            return isNullish(match) ? undefined : `${match[1]}/${match[2]}`;
        },
    },
];

/** Undefined when the text isn't a web address. Notices hold the odd bare host (www.bsr.de) and dangling `&`. */
export const normalizeUrl = (raw: string): URL | undefined => {
    const text = raw.trim();
    // a colon followed by digits is a port, not a scheme
    const withScheme = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`;
    if (!URL.canParse(withScheme)) return undefined;

    const url = new URL(withScheme);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
    // never sent to the server, so it can't change the page
    url.hash = '';
    url.search = url.search.replace(/[?&]+$/, '');
    return url;
};

export const matchDocumentUrl = (raw: string): DocumentLinkKey | undefined => {
    const url = normalizeUrl(raw);
    if (isNullish(url)) return undefined;

    const host = url.hostname.replace(/^www\./, '');
    for (const { platform, tenderKey } of platformMatchers) {
        const key = tenderKey(url);
        if (!isNullish(key) && key !== '') return { platform, host, tenderKey: key, url: url.href };
    }
    return { platform: 'generic', host, tenderKey: url.href, url: url.href };
};

export const linkKeyText = ({ platform, host, tenderKey }: Pick<DocumentLinkKey, 'platform' | 'host' | 'tenderKey'>) =>
    `${platform}|${host}|${tenderKey}`;
