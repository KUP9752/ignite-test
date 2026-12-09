ALTER TABLE "documentFile" ADD COLUMN "remoteVersion" text;--> statement-breakpoint
ALTER TABLE "documentFile" DROP COLUMN "remoteSize";--> statement-breakpoint
ALTER TABLE "documentFile" DROP COLUMN "remoteModifiedAt";--> statement-breakpoint
ALTER TABLE "documentFile" DROP COLUMN "remoteEtag";