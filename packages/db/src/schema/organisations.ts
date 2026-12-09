import type { OrganisationKind } from '@ignite/companies';
import { index, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { rawNotice } from './rawNotice';

/** One buyer or company, however many notices and sources name it, and however they spell it. */
export const organisation = pgTable('organisation', {
    id: uuid().primaryKey().defaultRandom(),
    // the name and kind its mentions give most often
    name: text().notNull(),
    kind: text().$type<OrganisationKind>().notNull().default('unknown'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, t => [
    index('IX_organisation_name_trgm').using('gin', t.name.op('gin_trgm_ops')),
]);

/** What makes mentions one organisation: an identifier, or a name at a postcode. See partyKeys. */
export const organisationKey = pgTable('organisationKey', {
    key: text().primaryKey(),
    organisationId: uuid().notNull().references(() => organisation.id, { onDelete: 'cascade' }),
}, t => [
    index('IX_organisationKey_organisationId').on(t.organisationId),
]);

export type PartyRole = 'buyer' | 'winner';

/** A buyer or winner as one notice names it, and the organisation it was found to be. */
export const organisationMention = pgTable('organisationMention', {
    rawNoticeId: uuid().notNull().references(() => rawNotice.id, { onDelete: 'cascade' }),
    role: text().$type<PartyRole>().notNull(),
    // its place among the notice's parties of that role
    position: integer().notNull(),
    // not cascaded: a merge moves an organisation's mentions before deleting it
    organisationId: uuid().notNull().references(() => organisation.id),
    name: text().notNull(),
    identifier: text(),
    legalType: text(),
    size: text(),
    city: text(),
    postCode: text(),
    country: text(),
    website: text(),
    kind: text().$type<OrganisationKind>().notNull(),
}, t => [
    primaryKey({ columns: [t.rawNoticeId, t.role, t.position] }),
    index('IX_organisationMention_organisationId').on(t.organisationId),
]);

export type Organisation = typeof organisation.$inferSelect;
export type OrganisationKey = typeof organisationKey.$inferSelect;
export type OrganisationMention = typeof organisationMention.$inferSelect;
