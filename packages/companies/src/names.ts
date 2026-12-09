import { fold } from './fold';

const spelledOut: [RegExp, string][] = [
    [/gesellschaft mit beschraenkter haftung/g, 'gmbh'],
    [/\baktiengesellschaft\b/g, 'ag'],
    [/\beingetragener verein\b/g, 'ev'],
    [/\(?haftungsbeschraenkt\)?/g, ''],
];

// a legal form, with the "& Co. KG" that makes a GmbH & Co. KG a different company from the GmbH
const legalForm = /(?<=\S) (?:(?:ggmbh|gmbh|mbh|ag|ug|se)(?: & co(?: kgaa| kg| ohg)?)?|kgaa|kg|ohg|ev|eg|gbr|ek|partg(?:mbb)?)(?= |$)/;

/**
 * A company's name as it is compared with other notices' names: folded to ASCII, punctuation gone,
 * "+" and "und" before Co. read as "&", and nothing after its legal form, which is a department or
 * an address: "DB InfraGO AG – Geschäftsbereich Fahrweg (Bukr 16)" is "db infrago ag".
 * Empty when nothing is left.
 */
// what buyers write where they don't name the winner
const placeholder = /^(siehe\b|keine angabe|nicht (angegeben|bekannt|veroeffentlicht)|entfaellt|wird .* mitgeteilt|n ?a$|unbekannt|anonym)/;

export const companyName = (name: string): string => {
    let text = fold(name.replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'"));
    for (const [pattern, replacement] of spelledOut) text = text.replace(pattern, replacement);

    text = text
        .replace(/[+]/g, '&')
        .replace(/\bund co\b/g, '& co')
        // dots go, then letters left on their own join up: "e. V." and "g.m.b.h." are "ev" and "gmbh"
        .replace(/[^a-z0-9&]+/g, ' ')
        .replace(/\s*&\s*/g, ' & ')
        .replace(/\b(?:[a-z] )+[a-z]\b/g, letters => letters.replaceAll(' ', ''))
        .trim()
        // some platforms cut names at 35 characters, mid legal form
        .replace(/ (gm|gmb)$/, ' gmbh');
    if (placeholder.test(text)) return '';

    const form = legalForm.exec(text);
    return form ? text.slice(0, form.index + form[0].length) : text;
};

/** Whether the name ends in a private company's legal form, once read as companyName reads it. */
export const hasCompanyForm = (name: string) => legalForm.test(companyName(name));
