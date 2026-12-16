-- Fase 3 Parte 2: borradores de módulos del diseñador.
ALTER TABLE modules ADD CONSTRAINT modules_source_version_fk FOREIGN KEY (source_version_id) REFERENCES module_versions(id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE modules DROP CONSTRAINT modules_publication_status_ck;
--> statement-breakpoint
ALTER TABLE modules ADD CONSTRAINT modules_publication_status_ck CHECK (publication_status IN ('PUBLISHED', 'ARCHIVED', 'PRIVATE', 'PENDING', 'MERGED', 'DISCARDED'));
--> statement-breakpoint
-- Un módulo oficial siempre tiene código; un borrador todavía no.
ALTER TABLE modules ADD CONSTRAINT modules_code_when_official_ck CHECK (module_code IS NOT NULL OR publication_status IN ('PRIVATE', 'PENDING', 'MERGED', 'DISCARDED'));
--> statement-breakpoint
ALTER TABLE module_versions DROP CONSTRAINT module_versions_status_ck;
--> statement-breakpoint
ALTER TABLE module_versions ADD CONSTRAINT module_versions_status_ck CHECK (status IN ('DRAFT', 'PENDING', 'APPROVED'));
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
    -- El desglose de un borrador se reemplaza al editarlo; el de una versión aprobada sigue protegido por el disparador.
    EXECUTE 'GRANT UPDATE, DELETE ON module_version_components TO modulares_app';
  END IF;
END
$$;
--> statement-breakpoint
-- El desglose solo se cambia mientras la versión es un borrador. Al aprobar una versión
-- nueva, sus filas se insertan en la misma transacción que la crea.
CREATE OR REPLACE FUNCTION modulares_bom_only_draft() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
  v_created timestamptz;
  v_id uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.module_version_id ELSE NEW.module_version_id END;
BEGIN
  SELECT status, created_at INTO v_status, v_created FROM module_versions WHERE id = v_id;
  IF v_status <> 'DRAFT' AND NOT (TG_OP = 'INSERT' AND v_created = now()) THEN
    RAISE EXCEPTION 'el desglose de una versión enviada o aprobada no se modifica';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.module_version_id <> NEW.module_version_id THEN
    RAISE EXCEPTION 'una línea no cambia de versión';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER module_version_components_zz_only_draft BEFORE INSERT OR UPDATE OR DELETE ON module_version_components
  FOR EACH ROW EXECUTE FUNCTION modulares_bom_only_draft();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION modulares_module_source_same_company() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM module_versions v WHERE v.id = NEW.source_version_id AND v.company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'la versión de origen debe pertenecer a la misma empresa';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER modules_source_same_company BEFORE INSERT OR UPDATE OF source_version_id ON modules
  FOR EACH ROW WHEN (NEW.source_version_id IS NOT NULL) EXECUTE FUNCTION modulares_module_source_same_company();
