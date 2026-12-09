CREATE TABLE "tender" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tenderKey" (
	"key" text PRIMARY KEY NOT NULL,
	"tenderId" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tenderNotice" (
	"rawNoticeId" uuid PRIMARY KEY NOT NULL,
	"tenderId" uuid NOT NULL,
	"notice" jsonb NOT NULL,
	"version" integer NOT NULL,
	"normalizedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tenderKey" ADD CONSTRAINT "tenderKey_tenderId_tender_id_fk" FOREIGN KEY ("tenderId") REFERENCES "public"."tender"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenderNotice" ADD CONSTRAINT "tenderNotice_rawNoticeId_rawNotice_id_fk" FOREIGN KEY ("rawNoticeId") REFERENCES "public"."rawNotice"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenderNotice" ADD CONSTRAINT "tenderNotice_tenderId_tender_id_fk" FOREIGN KEY ("tenderId") REFERENCES "public"."tender"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "IX_tenderKey_tenderId" ON "tenderKey" USING btree ("tenderId");--> statement-breakpoint
CREATE INDEX "IX_tenderNotice_tenderId" ON "tenderNotice" USING btree ("tenderId");