CREATE TABLE "searchSet" (
	"key" text PRIMARY KEY NOT NULL,
	"definition" jsonb NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
