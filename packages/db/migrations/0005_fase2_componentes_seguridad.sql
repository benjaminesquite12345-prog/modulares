-- Fase 2 Parte 2: seguridad de componentes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON components, component_category_links, component_files, component_code_sequences TO modulares_app';
    EXECUTE 'REVOKE DELETE, TRUNCATE ON components, component_files, component_code_sequences FROM modulares_app';
    -- Las categorías de un componente se reemplazan al editarlo: es una relación auxiliar sin valor histórico
    -- (el cambio queda en la auditoría con los valores antes y después).
    EXECUTE 'GRANT DELETE ON component_category_links TO modulares_app';
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE components ADD CONSTRAINT components_status_ck CHECK (status IN ('ACTIVE', 'ARCHIVED'));
--> statement-breakpoint
ALTER TABLE components ADD CONSTRAINT components_dimensions_object_ck CHECK (jsonb_typeof(dimensions) = 'object');
--> statement-breakpoint
ALTER TABLE component_files ADD CONSTRAINT component_files_type_ck CHECK (file_type IN ('PHOTO', 'DRAWING', 'MODEL_3D'));
--> statement-breakpoint
ALTER TABLE component_files ADD CONSTRAINT component_files_status_ck CHECK (status IN ('ACTIVE', 'ARCHIVED'));
--> statement-breakpoint
-- Las relaciones solo pueden unir filas de la misma empresa.
CREATE OR REPLACE FUNCTION modulares_component_same_company() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'components' THEN
    IF NEW.material_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM materials m WHERE m.id = NEW.material_id AND m.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'el material debe pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'component_category_links' THEN
    IF NOT EXISTS (SELECT 1 FROM components c WHERE c.id = NEW.component_id AND c.company_id = NEW.company_id)
       OR NOT EXISTS (SELECT 1 FROM component_categories k WHERE k.id = NEW.category_id AND k.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'componente y categoría deben pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'component_files' THEN
    IF NOT EXISTS (SELECT 1 FROM components c WHERE c.id = NEW.component_id AND c.company_id = NEW.company_id)
       OR NOT EXISTS (SELECT 1 FROM files f WHERE f.id = NEW.file_id AND f.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'componente y archivo deben pertenecer a la misma empresa';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER components_same_company BEFORE INSERT OR UPDATE ON components
  FOR EACH ROW EXECUTE FUNCTION modulares_component_same_company();
--> statement-breakpoint
CREATE TRIGGER component_category_links_same_company BEFORE INSERT OR UPDATE ON component_category_links
  FOR EACH ROW EXECUTE FUNCTION modulares_component_same_company();
--> statement-breakpoint
CREATE TRIGGER component_files_same_company BEFORE INSERT OR UPDATE ON component_files
  FOR EACH ROW EXECUTE FUNCTION modulares_component_same_company();
--> statement-breakpoint
ALTER TABLE components ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY components_isolation ON components
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE component_category_links ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY component_category_links_isolation ON component_category_links
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE component_files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY component_files_isolation ON component_files
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE component_code_sequences ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY component_code_sequences_isolation ON component_code_sequences
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
