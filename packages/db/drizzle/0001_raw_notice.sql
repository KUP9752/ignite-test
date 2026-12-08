CREATE TABLE "rawNotice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"externalId" text NOT NULL,
	"publishedOn" date NOT NULL,
	"payload" jsonb NOT NULL,
	"fetchedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sourceCursor" (
	"source" text PRIMARY KEY NOT NULL,
	"lastLoadedOn" date NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "IX_rawNotice_source_externalId_uq" ON "rawNotice" USING btree ("source","externalId");