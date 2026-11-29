CREATE TABLE "component_category_links" (
	"company_id" uuid NOT NULL,
	"component_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	CONSTRAINT "component_category_links_component_id_category_id_pk" PRIMARY KEY("component_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "component_code_sequences" (
	"company_id" uuid NOT NULL,
	"prefix" varchar(20) NOT NULL,
	"last_value" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "component_code_sequences_company_id_prefix_pk" PRIMARY KEY("company_id","prefix")
);
--> statement-breakpoint
CREATE TABLE "component_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"component_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"file_type" varchar(20) NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"version_label" varchar(40),
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "components" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"modular_code" varchar(40) NOT NULL,
	"manufacturing_code" varchar(60),
	"name" varchar(200) NOT NULL,
	"description" text,
	"material_id" uuid,
	"dimensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "component_category_links" ADD CONSTRAINT "component_category_links_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_category_links" ADD CONSTRAINT "component_category_links_component_id_components_id_fk" FOREIGN KEY ("component_id") REFERENCES "public"."components"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_category_links" ADD CONSTRAINT "component_category_links_category_id_component_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."component_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_code_sequences" ADD CONSTRAINT "component_code_sequences_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_files" ADD CONSTRAINT "component_files_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_files" ADD CONSTRAINT "component_files_component_id_components_id_fk" FOREIGN KEY ("component_id") REFERENCES "public"."components"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_files" ADD CONSTRAINT "component_files_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "components" ADD CONSTRAINT "components_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "components" ADD CONSTRAINT "components_material_id_materials_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materials"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "component_category_links_category_idx" ON "component_category_links" USING btree ("company_id","category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "component_files_component_file_uq" ON "component_files" USING btree ("component_id","file_id");--> statement-breakpoint
CREATE INDEX "component_files_file_idx" ON "component_files" USING btree ("company_id","file_id");--> statement-breakpoint
CREATE UNIQUE INDEX "components_company_modular_code_uq" ON "components" USING btree ("company_id",lower("modular_code"));--> statement-breakpoint
CREATE UNIQUE INDEX "components_company_manufacturing_code_uq" ON "components" USING btree ("company_id",lower("manufacturing_code")) WHERE "components"."manufacturing_code" is not null;--> statement-breakpoint
CREATE INDEX "components_company_status_idx" ON "components" USING btree ("company_id","status");