import { hasCompanyForm } from './names';

/** authority: a public body. public-undertaking: a company the state controls. private: a private-law company. */
export type OrganisationKind = 'authority' | 'public-undertaking' | 'private' | 'unknown';

// BT-11 as TED codes it, and the German codes eForms-DE uses in its place
const authorities = /^(la|ra|cga|body-pl(-.*)?|grp-p-aut|eu-ins-bod-ag|eu-int-org|int-org|(anst|koerp|stift)-oer-.*|kommun-beh|oberst-.*|omu-.*)$/;

/**
 * What kind of organisation a notice names. A buyer's legal type says it; a winner has none, and
 * counts as private when its name ends in a company's legal form. So a Stadtwerke GmbH that wins
 * is private, and the same Stadtwerke buying is a public undertaking.
 */
export const organisationKind = ({ legalType, name }: { legalType?: string; name: string }): OrganisationKind => {
    if (legalType?.startsWith('pub-undert')) return 'public-undertaking';
    if (legalType?.startsWith('org-sub') || legalType === 'spec-rights-entity') return 'private';
    if (legalType && authorities.test(legalType)) return 'authority';
    return hasCompanyForm(name) ? 'private' : 'unknown';
};
