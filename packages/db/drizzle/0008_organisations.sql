CREATE TABLE "organisation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'unknown' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organisationKey" (
	"key" text PRIMARY KEY NOT NULL,
	"organisationId" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organisationMention" (
	"rawNoticeId" uuid NOT NULL,
	"role" text NOT NULL,
	"position" integer NOT NULL,
	"organisationId" uuid NOT NULL,
	"name" text NOT NULL,
	"identifier" text,
	"legalType" text,
	"size" text,
	"city" text,
	"postCode" text,
	"country" text,
	"website" text,
	"kind" text NOT NULL,
	CONSTRAINT "organisationMention_rawNoticeId_role_position_pk" PRIMARY KEY("rawNoticeId","role","position")
);
--> statement-breakpoint
ALTER TABLE "tenderNotice" ADD COLUMN "partiesVersion" integer;--> statement-breakpoint
ALTER TABLE "organisationKey" ADD CONSTRAINT "organisationKey_organisationId_organisation_id_fk" FOREIGN KEY ("organisationId") REFERENCES "public"."organisation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisationMention" ADD CONSTRAINT "organisationMention_rawNoticeId_rawNotice_id_fk" FOREIGN KEY ("rawNoticeId") REFERENCES "public"."rawNotice"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisationMention" ADD CONSTRAINT "organisationMention_organisationId_organisation_id_fk" FOREIGN KEY ("organisationId") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "IX_organisation_name_trgm" ON "organisation" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "IX_organisationKey_organisationId" ON "organisationKey" USING btree ("organisationId");--> statement-breakpoint
CREATE INDEX "IX_organisationMention_organisationId" ON "organisationMention" USING btree ("organisationId");