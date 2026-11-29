-- Fase 2 Parte 3: seguridad de familias, compatibilidades y solicitudes de componentes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON furniture_families, component_compatibilities, component_requests TO modulares_app';
    EXECUTE 'REVOKE DELETE, TRUNCATE ON furniture_families, component_compatibilities, component_requests FROM modulares_app';
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE furniture_families ADD CONSTRAINT furniture_families_status_ck CHECK (status IN ('ACTIVE', 'ARCHIVED'));
--> statement-breakpoint
ALTER TABLE component_compatibilities ADD CONSTRAINT component_compatibilities_status_ck CHECK (status IN ('ACTIVE', 'ARCHIVED'));
--> statement-breakpoint
ALTER TABLE component_requests ADD CONSTRAINT component_requests_status_ck CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'));
--> statement-breakpoint
ALTER TABLE component_requests ADD CONSTRAINT component_requests_dimensions_object_ck CHECK (jsonb_typeof(dimensions) = 'object');
--> statement-breakpoint
-- Las relaciones solo pueden unir filas de la misma empresa.
CREATE OR REPLACE FUNCTION modulares_family_same_company() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'component_compatibilities' THEN
    IF NOT EXISTS (SELECT 1 FROM components c WHERE c.id = NEW.component_id AND c.company_id = NEW.company_id)
       OR NOT EXISTS (SELECT 1 FROM furniture_families f WHERE f.id = NEW.furniture_family_id AND f.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'componente y familia deben pertenecer a la misma empresa';
    END IF;
  ELSIF TG_TABLE_NAME = 'component_requests' THEN
    IF NEW.proposed_material_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM materials m WHERE m.id = NEW.proposed_material_id AND m.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'el material debe pertenecer a la misma empresa';
    END IF;
    IF NEW.created_component_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM components c WHERE c.id = NEW.created_component_id AND c.company_id = NEW.company_id) THEN
      RAISE EXCEPTION 'el componente creado debe pertenecer a la misma empresa';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER component_compatibilities_same_company BEFORE INSERT OR UPDATE ON component_compatibilities
  FOR EACH ROW EXECUTE FUNCTION modulares_family_same_company();
--> statement-breakpoint
CREATE TRIGGER component_requests_same_company BEFORE INSERT OR UPDATE ON component_requests
  FOR EACH ROW EXECUTE FUNCTION modulares_family_same_company();
--> statement-breakpoint
ALTER TABLE furniture_families ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY furniture_families_isolation ON furniture_families
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE component_compatibilities ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY component_compatibilities_isolation ON component_compatibilities
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE component_requests ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY component_requests_isolation ON component_requests
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
