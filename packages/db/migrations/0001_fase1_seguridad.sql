-- Fase 1: seguridad de base de datos.
-- 1) Auditoría inmutable  2) Sin borrado físico para el rol de aplicación
-- 3) Row Level Security por empresa como segunda línea de defensa.

-- 1. Auditoría: solo inserción, para cualquier rol (incluido el propietario).
CREATE OR REPLACE FUNCTION modulares_audit_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs es inmutable: % no permitido', TG_OP;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION modulares_audit_immutable();
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION modulares_audit_immutable();
--> statement-breakpoint

-- 2. Permisos del rol de aplicación (se crea fuera de la migración: modulares_app).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO modulares_app';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO modulares_app';
    EXECUTE 'REVOKE DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public FROM modulares_app';
    EXECUTE 'REVOKE UPDATE ON audit_logs FROM modulares_app';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE ON TABLES TO modulares_app';
  END IF;
END
$$;
--> statement-breakpoint

-- 3. Row Level Security.
CREATE OR REPLACE FUNCTION modulares_current_company() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.company_id', true), '')::uuid
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION modulares_is_system() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.system', true), '') = 'on'
$$;
--> statement-breakpoint
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY companies_isolation ON companies
  USING (modulares_is_system() OR id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_settings_isolation ON company_settings
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE company_memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY memberships_isolation ON company_memberships
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY audit_isolation ON audit_logs
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company() OR company_id IS NULL);
--> statement-breakpoint
ALTER TABLE files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY files_isolation ON files
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
--> statement-breakpoint
ALTER TABLE file_versions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY file_versions_isolation ON file_versions
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
