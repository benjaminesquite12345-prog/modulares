ALTER TABLE "modules" ALTER COLUMN "module_code" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "modules" ADD COLUMN "source_version_id" uuid;--> statement-breakpoint
ALTER TABLE "modules" ADD COLUMN "review_note" varchar(500);