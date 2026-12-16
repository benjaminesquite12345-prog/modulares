CREATE TABLE "configuration_version_components" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"component_id" uuid NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"dimensions_override" jsonb,
	"unit_price_snapshot" numeric(14, 2),
	"currency_code" varchar(3),
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "configuration_version_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"file_type" varchar(20) NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "configuration_version_modules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"configuration_version_id" uuid NOT NULL,
	"module_version_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"position_data" jsonb,
	"orientation" varchar(20),
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "configuration_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"configuration_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"version_label" varchar(40),
	"overall_dimensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"seat_count" integer,
	"status" varchar(20) DEFAULT 'APPROVED' NOT NULL,
	"change_note" varchar(500),
	"created_by" uuid NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "furniture_configurations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"configuration_code" varchar(40),
	"name" varchar(200) NOT NULL,
	"family_id" uuid,
	"arrangement_type" varchar(20) NOT NULL,
	"description" text,
	"publication_status" varchar(20) DEFAULT 'PUBLISHED' NOT NULL,
	"source_version_id" uuid,
	"review_note" varchar(500),
	"expires_at" timestamp with time zone,
	"published_from_test" boolean DEFAULT false NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"notification_type" varchar(60) NOT NULL,
	"title" varchar(200) NOT NULL,
	"body" text,
	"entity_type" varchar(60),
	"entity_id" uuid,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "configuration_version_components" ADD CONSTRAINT "configuration_version_components_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_version_components" ADD CONSTRAINT "configuration_version_components_configuration_version_id_configuration_versions_id_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "public"."configuration_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_version_components" ADD CONSTRAINT "configuration_version_components_component_id_components_id_fk" FOREIGN KEY ("component_id") REFERENCES "public"."components"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_version_files" ADD CONSTRAINT "configuration_version_files_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_version_files" ADD CONSTRAINT "configuration_version_files_configuration_version_id_configuration_versions_id_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "public"."configuration_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_version_files" ADD CONSTRAINT "configuration_version_files_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_version_modules" ADD CONSTRAINT "configuration_version_modules_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_version_modules" ADD CONSTRAINT "configuration_version_modules_configuration_version_id_configuration_versions_id_fk" FOREIGN KEY ("configuration_version_id") REFERENCES "public"."configuration_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_version_modules" ADD CONSTRAINT "configuration_version_modules_module_version_id_module_versions_id_fk" FOREIGN KEY ("module_version_id") REFERENCES "public"."module_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_versions" ADD CONSTRAINT "configuration_versions_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuration_versions" ADD CONSTRAINT "configuration_versions_configuration_id_furniture_configurations_id_fk" FOREIGN KEY ("configuration_id") REFERENCES "public"."furniture_configurations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "furniture_configurations" ADD CONSTRAINT "furniture_configurations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "furniture_configurations" ADD CONSTRAINT "furniture_configurations_family_id_furniture_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."furniture_families"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "configuration_version_components_uq" ON "configuration_version_components" USING btree ("configuration_version_id","component_id");--> statement-breakpoint
CREATE UNIQUE INDEX "configuration_version_files_uq" ON "configuration_version_files" USING btree ("configuration_version_id","file_id");--> statement-breakpoint
CREATE UNIQUE INDEX "configuration_version_modules_uq" ON "configuration_version_modules" USING btree ("configuration_version_id","module_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "configuration_versions_number_uq" ON "configuration_versions" USING btree ("configuration_id","version_number");--> statement-breakpoint
CREATE UNIQUE INDEX "furniture_configurations_company_code_uq" ON "furniture_configurations" USING btree ("company_id",lower("configuration_code"));--> statement-breakpoint
CREATE INDEX "furniture_configurations_company_status_idx" ON "furniture_configurations" USING btree ("company_id","publication_status");--> statement-breakpoint
CREATE INDEX "notifications_recipient_idx" ON "notifications" USING btree ("recipient_id","read_at");