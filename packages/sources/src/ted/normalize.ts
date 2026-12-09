import { isEmpty, isNullish, isNumber, isPlainObject, isString, sumBy, unique, uniqueBy } from 'remeda';
import type { Money, NormalizedNotice, NoticeParty } from '../adapter';
import { cpvCodes } from '../cpv';
import { knownAmount } from '../money';
import { plainText } from '../text';

const list = (value: unknown): unknown[] => (isNullish(value) ? [] : Array.isArray(value) ? value : [value]);

// TED gives text as a map of languages, { deu: … }; German first, as the register reads German
const inGerman = (value: unknown): unknown =>
    isPlainObject(value) ? (value['deu'] ?? Object.values(value)[0]) : value;

const filled = (value: unknown) => (isString(value) && value.trim() !== '' ? plainText(value.trim()) : undefined);

const strings = (value: unknown) => list(inGerman(value)).map(filled).filter(isString);

const first = (value: unknown) => strings(value)[0];

type PartyColumns = Partial<Record<Exclude<keyof NoticeParty, 'name'>, string>>;

/**
 * One party per name. The other fields list one value per organisation in the same order, but an
 * organisation without the field is left out rather than left empty: a field whose list is shorter
 * than the names can't be told apart, so it is dropped.
 */
const parties = (payload: Record<string, unknown>, nameField: string, columns: PartyColumns): NoticeParty[] => {
    const names = list(inGerman(payload[nameField]));
    const aligned = Object.entries(columns)
        .map(([key, field]) => ({ key: key as keyof PartyColumns, values: list(inGerman(payload[field])) }))
        .filter(({ values }) => values.length === names.length);

    const found = names.flatMap((raw, index) => {
        const name = filled(raw);
        if (isNullish(name)) return [];
        const party: NoticeParty = { name };
        for (const { key, values } of aligned) {
            const value = filled(values[index]);
            if (!isNullish(value)) party[key] = value;
        }
        return [party];
    });

    return uniqueBy(found, party => `${party.name}\n${party.identifier ?? ''}`);
};

const buyers = (payload: Record<string, unknown>) =>
    parties(payload, 'buyer-name', {
        identifier: 'buyer-identifier',
        legalType: 'buyer-legal-type',
        city: 'buyer-city',
        postCode: 'buyer-post-code',
        country: 'buyer-country',
        website: 'buyer-internet-address',
    });

/**
 * winner-name repeats a name for every lot it won, so the organisations come from the tenderer
 * fields, kept to the names winner-name lists. A modification notice has no winner-name: its
 * tenderers are the contractor.
 */
const winners = (payload: Record<string, unknown>): NoticeParty[] => {
    const tenderers = parties(payload, 'organisation-name-tenderer', {
        identifier: 'organisation-identifier-tenderer',
        city: 'organisation-city-tenderer',
        postCode: 'organisation-post-code-tenderer',
        country: 'organisation-country-tenderer',
        size: 'winner-size',
        website: 'winner-internet-address',
    });
    const winnerNames = new Set(strings(payload['winner-name']));
    if (winnerNames.size === 0) return tenderers;

    const won = tenderers.filter(tenderer => winnerNames.has(tenderer.name));
    return isEmpty(won) ? [...winnerNames].map(name => ({ name })) : won;
};

const amount = (value: unknown) => knownAmount(list(value).find(item => isString(item) || isNumber(item)));

const money = (value: unknown, currency: unknown): Money | undefined => {
    const parsed = amount(value);
    const code = first(currency);
    return isNullish(parsed) || isNullish(code) ? undefined : { amount: parsed, currency: code };
};

// a notice without a total has its lots' values, which add up when they share a currency
const awardedValue = (payload: Record<string, unknown>): Money | undefined => {
    const total = money(payload['result-value-notice'], payload['result-value-cur-notice']);
    if (!isNullish(total)) return total;

    const lots = list(payload['result-value-lot']).map(value => amount(value));
    const currencies = unique(strings(payload['result-value-cur-lot']));
    if (isEmpty(lots) || lots.some(isNullish) || currencies.length !== 1) return undefined;
    return { amount: sumBy(lots as number[], value => value), currency: currencies[0]! };
};

export const normalizeTedNotice = (payload: Record<string, unknown>): NormalizedNotice => {
    const notice: NormalizedNotice = {
        noticeIdentifier: first(payload['notice-identifier']),
        procedureIdentifier: first(payload['procedure-identifier']),
        noticeType: first(payload['notice-type']),
        procedureType: first(payload['procedure-type']),
        contractNature: first(payload['contract-nature-main-proc']),
        title: first(payload['title-proc']),
        description: first(payload['description-proc']),
        lotTitles: unique(strings(payload['title-lot'])),
        lotDescriptions: unique(strings(payload['description-lot'])),
        cpv: cpvCodes(strings(payload['classification-cpv'])),
        regions: unique(strings(payload['place-of-performance-subdiv-lot'])),
        buyers: buyers(payload),
        winners: winners(payload),
        estimatedValue: money(payload['estimated-value-proc'], payload['estimated-value-cur-proc']),
        awardedValue: awardedValue(payload),
    };

    // jsonb drops undefined keys anyway; leaving them out here keeps a stored notice equal to a fresh one
    return Object.fromEntries(Object.entries(notice).filter(([, value]) => value !== undefined)) as NormalizedNotice;
};
