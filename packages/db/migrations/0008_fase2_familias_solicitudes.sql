CREATE TABLE "component_compatibilities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"component_id" uuid NOT NULL,
	"furniture_family_id" uuid NOT NULL,
	"rule_id" uuid,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "component_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"description" text,
	"proposed_material_id" uuid,
	"dimensions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" varchar(500),
	"created_component_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "furniture_families" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" varchar(20) NOT NULL,
	"name" varchar(150) NOT NULL,
	"description" text,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "component_compatibilities" ADD CONSTRAINT "component_compatibilities_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_compatibilities" ADD CONSTRAINT "component_compatibilities_component_id_components_id_fk" FOREIGN KEY ("component_id") REFERENCES "public"."components"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_compatibilities" ADD CONSTRAINT "component_compatibilities_furniture_family_id_furniture_families_id_fk" FOREIGN KEY ("furniture_family_id") REFERENCES "public"."furniture_families"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_requests" ADD CONSTRAINT "component_requests_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_requests" ADD CONSTRAINT "component_requests_proposed_material_id_materials_id_fk" FOREIGN KEY ("proposed_material_id") REFERENCES "public"."materials"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_requests" ADD CONSTRAINT "component_requests_created_component_id_components_id_fk" FOREIGN KEY ("created_component_id") REFERENCES "public"."components"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "furniture_families" ADD CONSTRAINT "furniture_families_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "component_compatibilities_component_family_uq" ON "component_compatibilities" USING btree ("component_id","furniture_family_id");--> statement-breakpoint
CREATE INDEX "component_compatibilities_family_idx" ON "component_compatibilities" USING btree ("company_id","furniture_family_id","status");--> statement-breakpoint
CREATE INDEX "component_requests_company_status_idx" ON "component_requests" USING btree ("company_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "furniture_families_company_code_uq" ON "furniture_families" USING btree ("company_id",lower("code"));