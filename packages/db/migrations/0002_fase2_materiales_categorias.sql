CREATE TABLE "component_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"parent_id" uuid,
	"code" varchar(20) NOT NULL,
	"name" varchar(150) NOT NULL,
	"description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "component_category_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"proposed_by" uuid NOT NULL,
	"parent_id" uuid,
	"name" varchar(150) NOT NULL,
	"description" text,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" varchar(500),
	"created_category_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "materials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" varchar(30) NOT NULL,
	"name" varchar(150) NOT NULL,
	"description" text,
	"status" varchar(20) DEFAULT 'ACTIVE' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"updated_by" uuid
);
--> statement-breakpoint
ALTER TABLE "component_categories" ADD CONSTRAINT "component_categories_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_categories" ADD CONSTRAINT "component_categories_parent_id_component_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."component_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_category_proposals" ADD CONSTRAINT "component_category_proposals_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_category_proposals" ADD CONSTRAINT "component_category_proposals_parent_id_component_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."component_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "component_category_proposals" ADD CONSTRAINT "component_category_proposals_created_category_id_component_categories_id_fk" FOREIGN KEY ("created_category_id") REFERENCES "public"."component_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materials" ADD CONSTRAINT "materials_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "component_categories_company_code_uq" ON "component_categories" USING btree ("company_id",lower("code"));--> statement-breakpoint
CREATE INDEX "component_categories_parent_idx" ON "component_categories" USING btree ("company_id","parent_id");--> statement-breakpoint
CREATE INDEX "category_proposals_company_status_idx" ON "component_category_proposals" USING btree ("company_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "materials_company_code_uq" ON "materials" USING btree ("company_id",lower("code"));