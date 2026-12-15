-- Fase 3 Parte 1: seguridad de módulos.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON modules, module_versions, module_code_sequences TO modulares_app';
    -- El desglose y los archivos de una versión solo se añaden: nunca se cambian ni se borran.
    EXECUTE 'GRANT SELECT, INSERT ON module_version_components, module_version_files TO modulares_app';
    EXECUTE 'REVOKE DELETE, TRUNCATE ON modules, module_versions, module_code_sequences, module_version_components, module_version_files FROM modulares_app';
    EXECUTE 'REVOKE UPDATE ON module_version_components, module_version_files FROM modulares_app';
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE modules ADD CONSTRAINT modules_publication_status_ck CHECK (publication_status IN ('PUBLISHED', 'ARCHIVED'));
--> statement-breakpoint
ALTER TABLE module_versions ADD CONSTRAINT module_versions_status_ck CHECK (status IN ('APPROVED'));
--> statement-breakpoint
ALTER TABLE module_versions ADD CONSTRAINT module_versions_number_ck CHECK (version_number >= 1);
--> statement-breakpoint
ALTER TABLE module_versions ADD CONSTRAINT module_versions_seats_ck CHECK (seat_count IS NULL OR seat_count >= 0);
--> statement-breakpoint
ALTER TABLE module_versions ADD CONSTRAINT module_versions_dimensions_object_ck CHECK (jsonb_typeof(dimensions) = 'object');
--> statement-breakpoint
ALTER TABLE module_version_components ADD CONSTRAINT module_version_components_quantity_ck CHECK (quantity > 0);
--> statement-breakpoint
ALTER TABLE module_version_files ADD CONSTRAINT module_version_files_type_ck CHECK (file_type IN ('IMAGE', 'DRAWING', 'MODEL_3D'));
--> statement-breakpoint
-- Una versión aprobada es histórica: no se modifica (Documento 04 §6 y §7).
CREATE OR REPLACE FUNCTION modulares_module_version_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'APPROVED' THEN
    RAISE EXCEPTION 'una versión aprobada no se modifica';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER module_versions_immutable BEFORE UPDATE ON module_versions
  FOR EACH ROW EXECUTE FUNCTION modulares_module_version_immutable();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION modulares_module_same_company() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'modules' THEN
    IF NEW.family_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM furniture_families f WHERE f.id = NEW.family_id AND f.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'la familia debe pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'module_versions' THEN
    IF NOT EXISTS (SELECT 1 FROM modules m WHERE m.id = NEW.module_id AND m.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'la versión y el módulo deben pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'module_version_components' THEN
    IF NOT EXISTS (SELECT 1 FROM module_versions v WHERE v.id = NEW.module_version_id AND v.company_id = NEW.company_id)
       OR NOT EXISTS (SELECT 1 FROM components c WHERE c.id = NEW.component_id AND c.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'versión y componente deben pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'module_version_files' THEN
    IF NOT EXISTS (SELECT 1 FROM module_versions v WHERE v.id = NEW.module_version_id AND v.company_id = NEW.company_id)
       OR NOT EXISTS (SELECT 1 FROM files f WHERE f.id = NEW.file_id AND f.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'versión y archivo deben pertenecer a la misma empresa';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER modules_same_company BEFORE INSERT OR UPDATE ON modules
  FOR EACH ROW EXECUTE FUNCTION modulares_module_same_company();
--> statement-breakpoint
CREATE TRIGGER module_versions_same_company BEFORE INSERT ON module_versions
  FOR EACH ROW EXECUTE FUNCTION modulares_module_same_company();
--> statement-breakpoint
CREATE TRIGGER module_version_components_same_company BEFORE INSERT ON module_version_components
  FOR EACH ROW EXECUTE FUNCTION modulares_module_same_company();
--> statement-breakpoint
CREATE TRIGGER module_version_files_same_company BEFORE INSERT ON module_version_files
  FOR EACH ROW EXECUTE FUNCTION modulares_module_same_company();
--> statement-breakpoint
ALTER TABLE modules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY modules_isolation ON modules
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE module_versions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY module_versions_isolation ON module_versions
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE module_version_components ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY module_version_components_isolation ON module_version_components
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE module_version_files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY module_version_files_isolation ON module_version_files
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE module_code_sequences ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY module_code_sequences_isolation ON module_code_sequences
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
