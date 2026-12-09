import { unique } from 'remeda';
import { fold } from './fold';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// a German VAT number has nine digits; platforms add suffixes such as _1 per tender
const germanVat = /\bDE ?(\d{3}) ?(\d{3}) ?(\d{3})(?:_\d+)?\b/;

const foreignVat = /^(AT|BE|BG|CH|CY|CZ|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)(U?\d[0-9A-Z]{7,12})$/;

// the court is the words after the number, up to anything else ("HRB 83442 München, USt-IdNr …"),
// or an Amtsgericht named anywhere ("AG Koblenz, HRB: 28486"); numbers may be grouped ("HRB 725 438 Ulm")
const register = /\b(HRB|HRA|GnR|PR|VR)\s*:?\s*(\d+(?: \d{3})*)\b([\p{L} .()-]*)/iu;
const namedCourt = /\b(?:AG|Amtsgericht)\s+([\p{L}][\p{L} .-]*?)(?=\s*(?:[,;)]|HR|$))/iu;

// Bavaria's reporting units and the municipality key (AGS) name public buyers
const reportingUnit = /Berichtseinheit-ID\s*:?\s*(\d+)/i;
const municipality = /Gemeindeschl(?:ue|ü)ssel\s*:?\s*([\d ]{8,12})/i;

// a court's name says where the number is valid: "Amtsgericht München", "AG München" and "München" are one court
// Berlin's register court is Charlottenburg, written as B, Berlin or Charlottenburg
const court = (text: string) => {
    const name = fold(text)
        .replace(/\b(amtsgericht|registergericht|ag|beim)\b/g, ' ')
        .replace(/[^a-z]+/g, ' ')
        .trim();
    return /^(b|berlin|berlin charlottenburg|charlottenburg)$/.test(name) ? 'charlottenburg' : name;
};

// grobadressierung, optional feinadressierung, check digits; e-invoicing scheme 0204 is the Leitweg-ID
const leitweg = /^(?:(?:leitweg-?id|0204)\s*:?\s*)?(\d{2,12}(?:-[0-9a-z]{1,30})?-\d{2})$/i;

/**
 * The keys an organisation identifier stands for, from what notices actually hold: VAT numbers with
 * spaces and suffixes, register numbers with their court, Leitweg-IDs, the UUIDs some buyers give
 * their own records, and stand-ins (DE0000000, "keine Angabe", "---") that stand for nothing.
 * A register number without its court is no key: every court counts from 1.
 */
export const identifierKeys = (raw: string | undefined): string[] => {
    const text = raw?.trim() ?? '';
    if (text === '') return [];
    if (uuid.test(text)) return [`uuid:${text.toLowerCase()}`];

    const keys: string[] = [];

    const vat = germanVat.exec(text.toUpperCase());
    const vatDigits = vat ? `${vat[1]}${vat[2]}${vat[3]}` : undefined;
    if (vatDigits && !/^(\d)\1{8}$/.test(vatDigits)) keys.push(`vat:DE${vatDigits}`);

    const foreign = foreignVat.exec(text.toUpperCase().replace(/[\s.-]/g, ''));
    if (foreign) keys.push(`vat:${foreign[1]}${foreign[2]}`);

    const registered = register.exec(text);
    const registerCourt = registered ? court(registered[3]!) || court(namedCourt.exec(text)?.[1] ?? '') : '';
    if (registered && registerCourt !== '') {
        keys.push(`register:${registered[1]!.toUpperCase()}:${Number(registered[2]!.replaceAll(' ', ''))}:${registerCourt}`);
    }

    const unit = reportingUnit.exec(text);
    if (unit) keys.push(`reporting-unit:${Number(unit[1])}`);

    const ags = municipality.exec(text)?.[1]!.replaceAll(' ', '');
    if (ags && ags.length === 8) keys.push(`ags:${ags}`);

    const routing = leitweg.exec(text);
    if (routing) keys.push(`leitweg:${routing[1]!.toLowerCase()}`);

    return unique(keys);
};
