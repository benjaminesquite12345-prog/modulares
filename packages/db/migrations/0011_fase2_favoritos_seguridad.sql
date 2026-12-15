-- Fase 2 Parte 4: favoritos personales.
-- Quitar un favorito lo borra: es una preferencia personal sin valor histórico.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'modulares_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, DELETE ON component_favorites TO modulares_app';
    EXECUTE 'REVOKE UPDATE, TRUNCATE ON component_favorites FROM modulares_app';
  END IF;
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION modulares_favorite_same_company() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM components c WHERE c.id = NEW.component_id AND c.company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'el componente debe pertenecer a la misma empresa';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER component_favorites_same_company BEFORE INSERT OR UPDATE ON component_favorites
  FOR EACH ROW EXECUTE FUNCTION modulares_favorite_same_company();
--> statement-breakpoint
ALTER TABLE component_favorites ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Cada persona solo ve y cambia su propia lista, dentro de su empresa.
CREATE POLICY component_favorites_owner ON component_favorites
  USING (modulares_is_system() OR (company_id = modulares_current_company() AND user_id = nullif(current_setting('app.user_id', true), '')::uuid))
  WITH CHECK (modulares_is_system() OR (company_id = modulares_current_company() AND user_id = nullif(current_setting('app.user_id', true), '')::uuid));
