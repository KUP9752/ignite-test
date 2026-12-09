import { isDefined, isEmpty, isNullish, unique, uniqueBy } from 'remeda';
import type { Money, NormalizedNotice, NoticeParty } from '../adapter';
import { cpvCodes } from '../cpv';
import { knownAmount } from '../money';
import { eformsExtension, germanText, noticeRoot, path, text, texts, type OeffentlichevergabeNotice, type XmlNode } from './notice';

/** Walks down from each of `nodes` through elements named in order, collecting every match. */
const pathAll = (nodes: XmlNode[], ...names: string[]) => nodes.flatMap(node => path(node, ...names));

const listed = (nodes: XmlNode[], listName: string) => nodes.filter(node => node['@_listName'] === listName);

const money = (node: XmlNode | undefined): Money | undefined => {
    const amount = knownAmount(text(node));
    const currency = node?.['@_currencyID'];
    return isNullish(amount) || typeof currency !== 'string' ? undefined : { amount, currency };
};

// eForms-DE keeps an organisation in the extension as a Company; eforms-sdk-0.1 writes a Party in place.
// Both have the same elements
const party = (node: XmlNode): NoticeParty | undefined => {
    const name = germanText(path(node, 'PartyName', 'Name'));
    if (isNullish(name)) return undefined;

    const found: NoticeParty = {
        name,
        identifier: text(path(node, 'PartyLegalEntity', 'CompanyID')[0]),
        size: text(path(node, 'CompanySizeCode')[0]),
        city: text(path(node, 'PostalAddress', 'CityName')[0]),
        postCode: text(path(node, 'PostalAddress', 'PostalZone')[0]),
        country: text(path(node, 'PostalAddress', 'Country', 'IdentificationCode')[0]),
        website: text(path(node, 'WebsiteURI')[0]),
    };
    return Object.fromEntries(Object.entries(found).filter(([, value]) => isDefined(value))) as NoticeParty;
};

const uniqueParties = (parties: (NoticeParty | undefined)[]) =>
    uniqueBy(parties.filter(isDefined), found => `${found.name}\n${found.identifier ?? ''}`);

/** The extension's organisations by their ORG-… id. */
const organisations = (extension: XmlNode | undefined) =>
    new Map(
        path(extension ?? {}, 'Organizations', 'Organization', 'Company').map(company => [
            text(path(company, 'PartyIdentification', 'ID')[0]),
            party(company),
        ]),
    );

const buyers = (root: XmlNode, organisationsById: Map<string | undefined, NoticeParty | undefined>) =>
    uniqueParties(path(root, 'ContractingParty').flatMap(contractingParty => {
        const legalType = text(listed(path(contractingParty, 'ContractingPartyType', 'PartyTypeCode'), 'buyer-legal-type')[0]);
        return path(contractingParty, 'Party').map(node => {
            const referenced = organisationsById.get(text(path(node, 'PartyIdentification', 'ID')[0]));
            const found = referenced ?? party(node);
            return isNullish(found) || isNullish(legalType) ? found : { ...found, legalType };
        });
    }));

/**
 * eForms-DE: a lot result chooses its winning tenders (selec-w), each tender has a tendering party,
 * and the party's tenderers are organisations. A notice whose results choose no winner, such as a
 * modification, names the contractor as its only tendering party.
 * eforms-sdk-0.1: the winners are written into the tender result.
 */
const winners = (root: XmlNode, organisationsById: Map<string | undefined, NoticeParty | undefined>) => {
    const result = path(eformsExtension(root)[0] ?? {}, 'NoticeResult')[0];
    if (isNullish(result)) {
        return uniqueParties([
            ...path(root, 'TenderResult', 'WinningParty', 'Party'),
            ...path(root, 'ProcurementProjectLot', 'TenderResult', 'WinningParty', 'Party'),
        ].map(party));
    }

    const winningTenders = new Set(texts(
        path(result, 'LotResult')
            .filter(lot => text(listed(path(lot, 'TenderResultCode'), 'winner-selection-status')[0]) === 'selec-w')
            .flatMap(lot => path(lot, 'LotTender', 'ID')),
    ));
    const partyIds = new Set(texts(
        path(result, 'LotTender')
            .filter(tender => isEmpty(winningTenders) || winningTenders.has(text(path(tender, 'ID')[0]) ?? ''))
            .flatMap(tender => path(tender, 'TenderingParty', 'ID')),
    ));

    return uniqueParties(
        path(result, 'TenderingParty')
            .filter(tenderingParty => isEmpty(winningTenders) || partyIds.has(text(path(tenderingParty, 'ID')[0]) ?? ''))
            .flatMap(tenderingParty => texts(path(tenderingParty, 'Tenderer', 'ID')))
            .map(id => organisationsById.get(id)),
    );
};

const cpvOf = (projects: XmlNode[]) =>
    cpvCodes(texts(listed(
        [
            ...pathAll(projects, 'MainCommodityClassification', 'ItemClassificationCode'),
            ...pathAll(projects, 'AdditionalCommodityClassification', 'ItemClassificationCode'),
        ],
        'cpv',
    )));

export const normalizeOeffentlichevergabeNotice = (payload: Record<string, unknown>): NormalizedNotice => {
    const notice = payload as OeffentlichevergabeNotice;
    const root = noticeRoot(notice.eforms);
    const extension = eformsExtension(root)[0];
    const organisationsById = organisations(extension);
    const project = path(root, 'ProcurementProject');
    const lotProjects = path(root, 'ProcurementProjectLot', 'ProcurementProject');

    const normalized: NormalizedNotice = {
        noticeIdentifier: notice['notice-identifier'],
        procedureIdentifier: notice['procedure-identifier'],
        buyerReference: notice['internal-identifier-proc'],
        noticeType: notice['notice-type'],
        procedureType: text(listed(path(root, 'TenderingProcess', 'ProcedureCode'), 'procurement-procedure-type')[0]),
        contractNature: text(listed(path(root, 'ProcurementProject', 'ProcurementTypeCode'), 'contract-nature')[0]),
        title: notice['title-proc'],
        description: germanText(path(root, 'ProcurementProject', 'Description')),
        lotTitles: unique(notice['title-lot']),
        lotDescriptions: unique(lotProjects.map(lot => germanText(path(lot, 'Description'))).filter(isDefined)),
        cpv: cpvOf([...project, ...lotProjects]),
        // DEZZZ is NUTS for "somewhere in Germany"
        regions: unique(texts(listed(
            pathAll([...project, ...lotProjects], 'RealizedLocation', 'Address', 'CountrySubentityCode'),
            'nuts',
        ))).filter(region => !region.endsWith('ZZZ')),
        buyers: buyers(root, organisationsById),
        winners: winners(root, organisationsById),
        estimatedValue: money(path(root, 'ProcurementProject', 'RequestedTenderTotal', 'EstimatedOverallContractAmount')[0]),
        awardedValue: money(path(extension ?? {}, 'NoticeResult', 'TotalAmount')[0]),
    };

    return Object.fromEntries(Object.entries(normalized).filter(([, value]) => value !== undefined)) as NormalizedNotice;
};
