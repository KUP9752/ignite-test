import { XMLParser } from 'fast-xml-parser';
import { isDefined, isNonNullish, isString, unique } from 'remeda';
import { plainText } from '../text';

/**
 * One notice version from the Bekanntmachungsservice, as stored in rawNotice.payload.
 * The keys the register needs sit at the top level, named as TED's search fields where they
 * mean the same thing; `eforms` keeps the notice exactly as published, so nothing is lost.
 */
export type OeffentlichevergabeNotice = {
    /** BT-701: a UUID for eForms-DE notices, a platform's number for the national eforms-sdk-0.1 ones */
    'notice-identifier': string;
    /** BT-757, as written in the notice: '01' and '1' both occur */
    'notice-version': string;
    /** BT-04, the same UUID TED shows for the procedure; absent from pin-only notices and most national ones */
    'procedure-identifier'?: string;
    /** BT-22, the buyer's own reference (Vergabenummer) */
    'internal-identifier-proc'?: string;
    /** BT-01: a directive (32014L0024, …) or a national basis (de-vob, de-vol, de-uvgo, other); absent on some national notices */
    'legal-basis'?: string;
    /** the notice type's list: competition, result, planning, cont-modif, … */
    'form-type'?: string;
    /** BT-02: cn-standard, can-standard, pin-only, … */
    'notice-type'?: string;
    /** OPP-070, the eForms subtype (1–40, E1–E6); only eForms-DE notices have one */
    'notice-subtype'?: string;
    /** the format flavour: eforms-de-2.1 for full notices, eforms-sdk-0.1 for the slim national ones */
    'customization-id'?: string;
    /** BT-500 of every buyer, the German name where a notice has several languages */
    'buyer-name': string[];
    /** BT-21 of the procedure */
    'title-proc'?: string;
    /** BT-21 of each lot (or part, in a planning notice), in notice order */
    'title-lot': string[];
    /** BT-131 per lot that has one, date and time aligned by index; times are null where a lot gives none */
    'deadline-receipt-tender-date-lot': string[];
    'deadline-receipt-tender-time-lot': (string | null)[];
    /** BT-1311, the deadline for requests to participate, in the same shape */
    'deadline-receipt-request-date-lot': string[];
    'deadline-receipt-request-time-lot': (string | null)[];
    /** BT-15: where the procurement documents are, without repeats */
    'document-url-lot': string[];
    /** the notice's eForms XML, unchanged */
    eforms: string;
};

// every element as an array, and every leaf as { '#text' }, so the notice is walked one way only
export type XmlNode = { '#text'?: string; [name: string]: XmlNode[] | string | undefined };

// prefixes differ between notices (cbc: in eForms-DE, ns3: in eforms-sdk-0.1), so they are dropped;
// tag values stay text, so a version '01' and an ID '0123' keep their zeros
const parser = new XMLParser({
    removeNSPrefix: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    parseAttributeValue: false,
    alwaysCreateTextNode: true,
    isArray: (_name, _path, _isLeaf, isAttribute) => !isAttribute,
});

const noticeRoots = ['ContractNotice', 'ContractAwardNotice', 'PriorInformationNotice'];

/** The child elements called `name` of every node in `nodes`. */
const children = (nodes: XmlNode[], name: string) =>
    nodes.flatMap(node => {
        const found = node[name];
        return Array.isArray(found) ? found : [];
    });

/** Walks down from `node` through elements named in order, collecting every match. */
export const path = (node: XmlNode, ...names: string[]) =>
    names.reduce<XmlNode[]>((nodes, name) => children(nodes, name), [node]);

export const text = (node: XmlNode | undefined) => {
    const value = node?.['#text'];
    return isString(value) && value.trim() !== '' ? plainText(value.trim()) : undefined;
};

export const texts = (nodes: XmlNode[]) => nodes.map(text).filter(isDefined);

// names come in one element per language: prefer German, as the register reads German
export const germanText = (nodes: XmlNode[]) =>
    text(nodes.find(node => node['@_languageID'] === 'DEU')) ?? texts(nodes)[0];

export const eformsExtension = (root: XmlNode) =>
    path(root, 'UBLExtensions', 'UBLExtension', 'ExtensionContent', 'EformsExtension');

// eForms-DE names buyers by a reference into the organisations of the extension;
// eforms-sdk-0.1 writes the name into the contracting party itself
const buyerNames = (root: XmlNode) => {
    const organisations = new Map(
        path(eformsExtension(root)[0] ?? {}, 'Organizations', 'Organization', 'Company').map(company => [
            text(path(company, 'PartyIdentification', 'ID')[0]),
            germanText(path(company, 'PartyName', 'Name')),
        ]),
    );
    const parties = path(root, 'ContractingParty', 'Party');
    const referenced = texts(parties.flatMap(party => path(party, 'PartyIdentification', 'ID')))
        .map(id => organisations.get(id));
    const named = parties.map(party => germanText(path(party, 'PartyName', 'Name')));

    return unique([...referenced, ...named].filter(isDefined));
};

/** Date and time of a period's end, per lot that has the period, aligned by index. */
const periodEnds = (lots: XmlNode[], period: string) => {
    const ends = lots
        .flatMap(lot => path(lot, 'TenderingProcess', period))
        .map(end => ({ date: text(path(end, 'EndDate')[0]), time: text(path(end, 'EndTime')[0]) ?? null }))
        .filter(end => isDefined(end.date));

    return { dates: ends.map(end => end.date!), times: ends.map(end => end.time) };
};

/** The notice element of an eForms XML document. */
export const noticeRoot = (xml: string): XmlNode => {
    const document = parser.parse(xml) as Record<string, XmlNode[] | undefined>;
    const root = noticeRoots.map(name => document[name]?.[0]).find(isNonNullish)
        ?? Object.entries(document).find(([name]) => !name.startsWith('?'))?.[1]?.[0];

    if (!isNonNullish(root)) throw new Error('Notice XML has no root element');
    return root;
};

const documentUrlPath = ['CallForTendersDocumentReference', 'Attachment', 'ExternalReference', 'URI'];

/**
 * Reads the register's fields out of one eForms notice.
 * `fallbackId` (the export's file name, `<id>-<version>.xml`) fills in an identifier or version the XML lacks.
 */
export const parseNotice = (xml: string, fallbackId?: { id: string; version: string }): OeffentlichevergabeNotice => {
    const root = noticeRoot(xml);

    const noticeIdentifier = text(path(root, 'ID')[0]) ?? fallbackId?.id;
    const noticeVersion = text(path(root, 'VersionID')[0]) ?? fallbackId?.version;
    if (!isDefined(noticeIdentifier) || !isDefined(noticeVersion)) {
        throw new Error('Notice XML has no notice identifier or version');
    }

    const noticeType = path(root, 'NoticeTypeCode')[0];
    const lots = path(root, 'ProcurementProjectLot');
    const tenderEnds = periodEnds(lots, 'TenderSubmissionDeadlinePeriod');
    const requestEnds = periodEnds(lots, 'ParticipationRequestReceptionPeriod');

    return {
        'notice-identifier': noticeIdentifier,
        'notice-version': noticeVersion,
        'procedure-identifier': text(path(root, 'ContractFolderID')[0]),
        'internal-identifier-proc': text(path(root, 'ProcurementProject', 'ID')[0]),
        'legal-basis': text(path(root, 'RegulatoryDomain')[0]),
        'form-type': noticeType?.['@_listName'] as string | undefined,
        'notice-type': text(noticeType),
        'notice-subtype': text(path(eformsExtension(root)[0] ?? {}, 'NoticeSubType', 'SubTypeCode')[0]),
        'customization-id': text(path(root, 'CustomizationID')[0]),
        'buyer-name': buyerNames(root),
        'title-proc': germanText(path(root, 'ProcurementProject', 'Name')),
        'title-lot': lots.map(lot => germanText(path(lot, 'ProcurementProject', 'Name'))).filter(isDefined),
        'deadline-receipt-tender-date-lot': tenderEnds.dates,
        'deadline-receipt-tender-time-lot': tenderEnds.times,
        'deadline-receipt-request-date-lot': requestEnds.dates,
        'deadline-receipt-request-time-lot': requestEnds.times,
        // BT-15 sits on lots; the procedure-level spot is read too, should a notice use it
        'document-url-lot': unique(texts([
            ...lots.flatMap(lot => path(lot, 'TenderingTerms', ...documentUrlPath)),
            ...path(root, 'TenderingTerms', ...documentUrlPath),
        ])),
        eforms: xml,
    };
};
