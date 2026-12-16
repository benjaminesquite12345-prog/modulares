-- Fase 3 Parte 3: seguridad de configuraciones completas y avisos.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON furniture_configurations, configuration_versions TO modulares_app';
    -- Las líneas de un borrador o prueba se reemplazan al editarlo; el disparador protege las versiones enviadas o aprobadas.
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON configuration_version_modules, configuration_version_components TO modulares_app';
    EXECUTE 'GRANT SELECT, INSERT ON configuration_version_files TO modulares_app';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON notifications TO modulares_app';
    EXECUTE 'REVOKE DELETE, TRUNCATE ON furniture_configurations, configuration_versions, configuration_version_files, notifications FROM modulares_app';
    EXECUTE 'REVOKE UPDATE ON configuration_version_files FROM modulares_app';
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE furniture_configurations ADD CONSTRAINT furniture_configurations_source_fk FOREIGN KEY (source_version_id) REFERENCES configuration_versions(id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE furniture_configurations ADD CONSTRAINT furniture_configurations_arrangement_ck CHECK (arrangement_type IN ('FACING', 'ISLAND'));
--> statement-breakpoint
ALTER TABLE furniture_configurations ADD CONSTRAINT furniture_configurations_status_ck CHECK (publication_status IN ('PUBLISHED', 'ARCHIVED', 'PRIVATE', 'PENDING', 'MERGED', 'DISCARDED', 'TEST'));
--> statement-breakpoint
ALTER TABLE furniture_configurations ADD CONSTRAINT furniture_configurations_code_when_official_ck CHECK (configuration_code IS NOT NULL OR publication_status IN ('PRIVATE', 'PENDING', 'MERGED', 'DISCARDED', 'TEST'));
--> statement-breakpoint
-- Una prueba siempre tiene fecha de vencimiento.
ALTER TABLE furniture_configurations ADD CONSTRAINT furniture_configurations_test_expires_ck CHECK (publication_status <> 'TEST' OR expires_at IS NOT NULL);
--> statement-breakpoint
ALTER TABLE configuration_versions ADD CONSTRAINT configuration_versions_status_ck CHECK (status IN ('DRAFT', 'PENDING', 'APPROVED'));
--> statement-breakpoint
ALTER TABLE configuration_versions ADD CONSTRAINT configuration_versions_number_ck CHECK (version_number >= 1);
--> statement-breakpoint
ALTER TABLE configuration_versions ADD CONSTRAINT configuration_versions_seats_ck CHECK (seat_count IS NULL OR seat_count >= 0);
--> statement-breakpoint
ALTER TABLE configuration_versions ADD CONSTRAINT configuration_versions_dimensions_object_ck CHECK (jsonb_typeof(overall_dimensions) = 'object');
--> statement-breakpoint
ALTER TABLE configuration_version_modules ADD CONSTRAINT configuration_version_modules_quantity_ck CHECK (quantity > 0);
--> statement-breakpoint
ALTER TABLE configuration_version_components ADD CONSTRAINT configuration_version_components_quantity_ck CHECK (quantity > 0);
--> statement-breakpoint
ALTER TABLE configuration_version_files ADD CONSTRAINT configuration_version_files_type_ck CHECK (file_type IN ('IMAGE', 'DRAWING', 'MODEL_3D'));
--> statement-breakpoint
CREATE TRIGGER configuration_versions_immutable BEFORE UPDATE ON configuration_versions
  FOR EACH ROW EXECUTE FUNCTION modulares_module_version_immutable();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION modulares_configuration_same_company() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'furniture_configurations' THEN
    IF NEW.family_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM furniture_families f WHERE f.id = NEW.family_id AND f.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'la familia debe pertenecer a la misma empresa';
    END IF;
    IF NEW.source_version_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM configuration_versions v WHERE v.id = NEW.source_version_id AND v.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'la versión de origen debe pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'configuration_versions' THEN
    IF NOT EXISTS (SELECT 1 FROM furniture_configurations c WHERE c.id = NEW.configuration_id AND c.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'la versión y la configuración deben pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'configuration_version_modules' THEN
    IF NOT EXISTS (SELECT 1 FROM configuration_versions v WHERE v.id = NEW.configuration_version_id AND v.company_id = NEW.company_id)
       OR NOT EXISTS (SELECT 1 FROM module_versions m WHERE m.id = NEW.module_version_id AND m.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'versión y módulo deben pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'configuration_version_components' THEN
    IF NOT EXISTS (SELECT 1 FROM configuration_versions v WHERE v.id = NEW.configuration_version_id AND v.company_id = NEW.company_id)
       OR NOT EXISTS (SELECT 1 FROM components c WHERE c.id = NEW.component_id AND c.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'versión y componente deben pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'configuration_version_files' THEN
    IF NOT EXISTS (SELECT 1 FROM configuration_versions v WHERE v.id = NEW.configuration_version_id AND v.company_id = NEW.company_id)
       OR NOT EXISTS (SELECT 1 FROM files f WHERE f.id = NEW.file_id AND f.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'versión y archivo deben pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'notifications' THEN
    IF NOT EXISTS (SELECT 1 FROM company_memberships m WHERE m.user_id = NEW.recipient_id AND m.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'el destinatario debe pertenecer a la empresa';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER furniture_configurations_same_company BEFORE INSERT OR UPDATE ON furniture_configurations
  FOR EACH ROW EXECUTE FUNCTION modulares_configuration_same_company();
--> statement-breakpoint
CREATE TRIGGER configuration_versions_same_company BEFORE INSERT ON configuration_versions
  FOR EACH ROW EXECUTE FUNCTION modulares_configuration_same_company();
--> statement-breakpoint
CREATE TRIGGER configuration_version_modules_same_company BEFORE INSERT OR UPDATE ON configuration_version_modules
  FOR EACH ROW EXECUTE FUNCTION modulares_configuration_same_company();
--> statement-breakpoint
CREATE TRIGGER configuration_version_components_same_company BEFORE INSERT OR UPDATE ON configuration_version_components
  FOR EACH ROW EXECUTE FUNCTION modulares_configuration_same_company();
--> statement-breakpoint
CREATE TRIGGER configuration_version_files_same_company BEFORE INSERT ON configuration_version_files
  FOR EACH ROW EXECUTE FUNCTION modulares_configuration_same_company();
--> statement-breakpoint
CREATE TRIGGER notifications_same_company BEFORE INSERT ON notifications
  FOR EACH ROW EXECUTE FUNCTION modulares_configuration_same_company();
--> statement-breakpoint
-- Las líneas solo cambian mientras la versión es borrador (DRAFT); al aprobar, se insertan
-- en la misma transacción que crea la versión.
CREATE OR REPLACE FUNCTION modulares_configuration_lines_only_draft() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
  v_created timestamptz;
  v_id uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.configuration_version_id ELSE NEW.configuration_version_id END;
BEGIN
  SELECT status, created_at INTO v_status, v_created FROM configuration_versions WHERE id = v_id;
  IF v_status <> 'DRAFT' AND NOT (TG_OP = 'INSERT' AND v_created = now()) THEN
    RAISE EXCEPTION 'el contenido de una versión enviada o aprobada no se modifica';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.configuration_version_id <> NEW.configuration_version_id THEN
    RAISE EXCEPTION 'una línea no cambia de versión';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER configuration_version_modules_zz_only_draft BEFORE INSERT OR UPDATE OR DELETE ON configuration_version_modules
  FOR EACH ROW EXECUTE FUNCTION modulares_configuration_lines_only_draft();
--> statement-breakpoint
CREATE TRIGGER configuration_version_components_zz_only_draft BEFORE INSERT OR UPDATE OR DELETE ON configuration_version_components
  FOR EACH ROW EXECUTE FUNCTION modulares_configuration_lines_only_draft();
--> statement-breakpoint
-- Una configuración solo usa versiones aprobadas de módulos oficiales.
CREATE OR REPLACE FUNCTION modulares_configuration_module_approved() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM module_versions v WHERE v.id = NEW.module_version_id AND v.status = 'APPROVED') THEN
    RAISE EXCEPTION 'solo se usan versiones aprobadas de módulos';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER configuration_version_modules_approved BEFORE INSERT OR UPDATE ON configuration_version_modules
  FOR EACH ROW EXECUTE FUNCTION modulares_configuration_module_approved();
--> statement-breakpoint
ALTER TABLE furniture_configurations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY furniture_configurations_isolation ON furniture_configurations
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE configuration_versions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY configuration_versions_isolation ON configuration_versions
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE configuration_version_modules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY configuration_version_modules_isolation ON configuration_version_modules
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE configuration_version_components ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY configuration_version_components_isolation ON configuration_version_components
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE configuration_version_files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY configuration_version_files_isolation ON configuration_version_files
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Un aviso se crea para cualquier persona de la empresa, pero solo su destinatario lo lee y lo marca.
CREATE POLICY notifications_insert ON notifications FOR INSERT
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
CREATE POLICY notifications_own ON notifications FOR SELECT
  USING (modulares_is_system() OR (company_id = modulares_current_company() AND recipient_id = nullif(current_setting('app.user_id', true), '')::uuid));
--> statement-breakpoint
CREATE POLICY notifications_own_update ON notifications FOR UPDATE
  USING (modulares_is_system() OR (company_id = modulares_current_company() AND recipient_id = nullif(current_setting('app.user_id', true), '')::uuid))
  WITH CHECK (modulares_is_system() OR (company_id = modulares_current_company() AND recipient_id = nullif(current_setting('app.user_id', true), '')::uuid));
