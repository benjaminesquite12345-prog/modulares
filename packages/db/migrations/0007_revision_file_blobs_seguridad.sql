-- Binarios en base de datos (solo entorno de revisión): aislados por empresa y sin borrado.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
    EXECUTE 'GRANT SELECT, INSERT ON file_blobs TO modulares_app';
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON file_blobs FROM modulares_app';
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE file_blobs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY file_blobs_isolation ON file_blobs
  USING (modulares_is_system() OR company_id = modulares_current_company())
  WITH CHECK (modulares_is_system() OR company_id = modulares_current_company());
