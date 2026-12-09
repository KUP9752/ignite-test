CREATE TABLE "documentBlob" (
	"sha256" text PRIMARY KEY NOT NULL,
	"size" bigint NOT NULL,
	"mimeType" text,
	"extractStatus" text DEFAULT 'pending' NOT NULL,
	"text" text,
	"textSha256" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documentFile" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documentLinkId" uuid NOT NULL,
	"path" text NOT NULL,
	"remoteSize" bigint,
	"remoteModifiedAt" timestamp with time zone,
	"remoteEtag" text,
	"currentSha256" text,
	"removedAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documentLink" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"platform" text NOT NULL,
	"host" text NOT NULL,
	"tenderKey" text NOT NULL,
	"url" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"manifestHash" text,
	"nextCheckAt" timestamp with time zone DEFAULT now(),
	"lastCheckedAt" timestamp with time zone,
	"lastChangedAt" timestamp with time zone,
	"failCount" integer DEFAULT 0 NOT NULL,
	"lastError" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documentVersion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"documentFileId" uuid NOT NULL,
	"sha256" text NOT NULL,
	"seenAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "noticeDocumentLink" (
	"rawNoticeId" uuid NOT NULL,
	"documentLinkId" uuid NOT NULL,
	"publishedUrl" text NOT NULL,
	"restricted" boolean NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "noticeDocumentLink_rawNoticeId_documentLinkId_pk" PRIMARY KEY("rawNoticeId","documentLinkId")
);
--> statement-breakpoint
ALTER TABLE "documentFile" ADD CONSTRAINT "documentFile_documentLinkId_documentLink_id_fk" FOREIGN KEY ("documentLinkId") REFERENCES "public"."documentLink"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentFile" ADD CONSTRAINT "documentFile_currentSha256_documentBlob_sha256_fk" FOREIGN KEY ("currentSha256") REFERENCES "public"."documentBlob"("sha256") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentVersion" ADD CONSTRAINT "documentVersion_documentFileId_documentFile_id_fk" FOREIGN KEY ("documentFileId") REFERENCES "public"."documentFile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documentVersion" ADD CONSTRAINT "documentVersion_sha256_documentBlob_sha256_fk" FOREIGN KEY ("sha256") REFERENCES "public"."documentBlob"("sha256") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noticeDocumentLink" ADD CONSTRAINT "noticeDocumentLink_rawNoticeId_rawNotice_id_fk" FOREIGN KEY ("rawNoticeId") REFERENCES "public"."rawNotice"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "noticeDocumentLink" ADD CONSTRAINT "noticeDocumentLink_documentLinkId_documentLink_id_fk" FOREIGN KEY ("documentLinkId") REFERENCES "public"."documentLink"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "IX_documentFile_documentLinkId_path_uq" ON "documentFile" USING btree ("documentLinkId","path");--> statement-breakpoint
CREATE UNIQUE INDEX "IX_documentLink_platform_host_tenderKey_uq" ON "documentLink" USING btree ("platform","host","tenderKey");--> statement-breakpoint
CREATE INDEX "IX_documentLink_nextCheckAt" ON "documentLink" USING btree ("nextCheckAt") WHERE "nextCheckAt" is not null;--> statement-breakpoint
CREATE INDEX "IX_documentVersion_documentFileId_seenAt" ON "documentVersion" USING btree ("documentFileId","seenAt");--> statement-breakpoint
CREATE INDEX "IX_noticeDocumentLink_documentLinkId" ON "noticeDocumentLink" USING btree ("documentLinkId");