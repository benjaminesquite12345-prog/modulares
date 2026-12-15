CREATE TABLE "module_code_sequences" (
	"company_id" uuid NOT NULL,
	"prefix" varchar(20) NOT NULL,
	"last_value" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "module_code_sequences_company_id_prefix_pk" PRIMARY KEY("company_id","prefix")
);
--> statement-breakpoint
CREATE TABLE "module_version_components" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"module_version_id" uuid NOT NULL,
	"component_id" uuid NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"dimensions_override" jsonb,
	"unit_price_snapshot" numeric(14, 2),
	"currency_code" varchar(3),
	"is_accessory" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "module_version_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"module_version_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"file_type" varchar(20) NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "module_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"module_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"version_label" varchar(40),
	"dimensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"seat_count" integer,
	"status" varchar(20) DEFAULT 'APPROVED' NOT NULL,
	"change_note" varchar(500),
	"created_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "modules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"module_code" varchar(40) NOT NULL,
	"name" varchar(200) NOT NULL,
	"family_id" uuid,
	"description" text,
	"publication_status" varchar(20) DEFAULT 'PUBLISHED' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "module_code_sequences" ADD CONSTRAINT "module_code_sequences_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_version_components" ADD CONSTRAINT "module_version_components_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_version_components" ADD CONSTRAINT "module_version_components_module_version_id_module_versions_id_fk" FOREIGN KEY ("module_version_id") REFERENCES "public"."module_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_version_components" ADD CONSTRAINT "module_version_components_component_id_components_id_fk" FOREIGN KEY ("component_id") REFERENCES "public"."components"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_version_files" ADD CONSTRAINT "module_version_files_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_version_files" ADD CONSTRAINT "module_version_files_module_version_id_module_versions_id_fk" FOREIGN KEY ("module_version_id") REFERENCES "public"."module_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_version_files" ADD CONSTRAINT "module_version_files_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_versions" ADD CONSTRAINT "module_versions_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "module_versions" ADD CONSTRAINT "module_versions_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_family_id_furniture_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."furniture_families"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "module_version_components_uq" ON "module_version_components" USING btree ("module_version_id","component_id");--> statement-breakpoint
CREATE UNIQUE INDEX "module_version_files_uq" ON "module_version_files" USING btree ("module_version_id","file_id");--> statement-breakpoint
CREATE UNIQUE INDEX "module_versions_module_number_uq" ON "module_versions" USING btree ("module_id","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX "modules_company_code_uq" ON "modules" USING btree ("company_id",lower("module_code"));--> statement-breakpoint
CREATE INDEX "modules_company_status_idx" ON "modules" USING btree ("company_id","publication_status");