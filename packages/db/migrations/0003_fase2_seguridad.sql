-- Fase 2: seguridad de materiales y categorías.
-- RLS por empresa, permisos del rol de aplicación, estados válidos y
-- garantía de que una categoría solo cuelga de otra de su misma empresa.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON materials, component_categories, component_category_proposals TO modulares_app';
    EXECUTE 'REVOKE DELETE, TRUNCATE ON materials, component_categories, component_category_proposals FROM modulares_app';
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE materials ADD CONSTRAINT materials_status_ck CHECK (status IN ('ACTIVE', 'ARCHIVED'));
--> statement-breakpoint
ALTER TABLE component_categories ADD CONSTRAINT component_categories_status_ck CHECK (status IN ('ACTIVE', 'ARCHIVED'));
--> statement-breakpoint
ALTER TABLE component_categories ADD CONSTRAINT component_categories_not_self_parent_ck CHECK (parent_id IS NULL OR parent_id <> id);
--> statement-breakpoint
ALTER TABLE component_category_proposals ADD CONSTRAINT category_proposals_status_ck CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION modulares_same_company_parent() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.parent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM component_categories p WHERE p.id = NEW.parent_id AND p.company_id = NEW.company_id
  ) THEN
    RAISE EXCEPTION 'la categoría padre debe pertenecer a la misma empresa';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER component_categories_same_company BEFORE INSERT OR UPDATE OF parent_id, company_id ON component_categories
  FOR EACH ROW EXECUTE FUNCTION modulares_same_company_parent();
--> statement-breakpoint
CREATE TRIGGER category_proposals_same_company BEFORE INSERT OR UPDATE OF parent_id, company_id ON component_category_proposals
  FOR EACH ROW EXECUTE FUNCTION modulares_same_company_parent();
--> statement-breakpoint
ALTER TABLE materials ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY materials_isolation ON materials
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE component_categories ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY component_categories_isolation ON component_categories
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE component_category_proposals ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY category_proposals_isolation ON component_category_proposals
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
