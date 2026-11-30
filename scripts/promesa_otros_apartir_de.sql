-- =============================================================================
-- Ejecutar en el SQL Editor.
--
-- cartera.t_promesa_otros.apartir_de reemplazó a partir_de. Las funciones que
-- todavía nombran partir_de se reescriben con apartir_de. No toca apartir_de
-- que ya exista: primero lo aparta y después lo devuelve.
-- =============================================================================

DO $$
DECLARE
  firma regprocedure;
  def text;
  nuevo text;
BEGIN
  FOR firma IN
    SELECT p.oid::regprocedure
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'cartera'
      AND replace(p.prosrc, 'apartir_de', '') LIKE '%partir_de%'
  LOOP
    def := pg_get_functiondef(firma);
    nuevo := replace(def, 'apartir_de', '___campo_fecha___');
    nuevo := replace(nuevo, 'partir_de', 'apartir_de');
    nuevo := replace(nuevo, '___campo_fecha___', 'apartir_de');
    EXECUTE nuevo;
  END LOOP;
END $$;
