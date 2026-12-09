CREATE TABLE "evaluation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenderId" uuid NOT NULL,
	"searchSetKey" text NOT NULL,
	"definitionHash" text NOT NULL,
	"inputsHash" text NOT NULL,
	"outcome" text NOT NULL,
	"score" real NOT NULL,
	"answers" jsonb,
	"model" text,
	"judgeError" text,
	"passagesRead" integer,
	"passagesTotal" integer NOT NULL,
	"evaluatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evaluationEvidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evaluationId" uuid NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"weight" real,
	"passage" text NOT NULL,
	"rawNoticeId" uuid,
	"noticeField" text,
	"documentVersionId" uuid,
	"documentPath" text,
	"position" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "evaluation" ADD CONSTRAINT "evaluation_tenderId_tender_id_fk" FOREIGN KEY ("tenderId") REFERENCES "public"."tender"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation" ADD CONSTRAINT "evaluation_searchSetKey_searchSet_key_fk" FOREIGN KEY ("searchSetKey") REFERENCES "public"."searchSet"("key") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "evaluationEvidence" ADD CONSTRAINT "evaluationEvidence_evaluationId_evaluation_id_fk" FOREIGN KEY ("evaluationId") REFERENCES "public"."evaluation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluationEvidence" ADD CONSTRAINT "evaluationEvidence_rawNoticeId_rawNotice_id_fk" FOREIGN KEY ("rawNoticeId") REFERENCES "public"."rawNotice"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluationEvidence" ADD CONSTRAINT "evaluationEvidence_documentVersionId_documentVersion_id_fk" FOREIGN KEY ("documentVersionId") REFERENCES "public"."documentVersion"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "IX_evaluation_tenderId_searchSetKey_uq" ON "evaluation" USING btree ("tenderId","searchSetKey");--> statement-breakpoint
CREATE INDEX "IX_evaluation_searchSetKey_outcome_score" ON "evaluation" USING btree ("searchSetKey","outcome","score");--> statement-breakpoint
CREATE INDEX "IX_evaluationEvidence_evaluationId" ON "evaluationEvidence" USING btree ("evaluationId");