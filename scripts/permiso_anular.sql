-- Permiso Anular separado de Eliminar.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
--
-- t_menu_usuario.anular permite Anular sin conceder Eliminar.
-- Quien ya tenia eliminar = 1 en Mantenimiento Pagos (PAG.MAN) recibe anular = 1,
-- para no perder Anular el dia del cambio. Despues se pueden separar a mano.
--
-- El Historial de un recibo usa secuencia ademas de serie y numero: al eliminar
-- se puede volver a grabar el mismo numero y cada vida del recibo queda en su hilo.

ALTER TABLE cartera.t_menu
  ADD COLUMN IF NOT EXISTS anular smallint NOT NULL DEFAULT 0;

ALTER TABLE cartera.t_menu_usuario
  ADD COLUMN IF NOT EXISTS anular smallint NOT NULL DEFAULT 0;

UPDATE cartera.t_menu
   SET anular = 1
 WHERE indice = 'PAG.MAN';

UPDATE cartera.t_menu_usuario
   SET anular = 1
 WHERE indice = 'PAG.MAN'
   AND eliminar = 1
   AND anular = 0;

CREATE OR REPLACE FUNCTION cartera.fn_puede(p_indice varchar, p_operacion text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = cartera, pg_temp
AS $$
  SELECT
    EXISTS (
      SELECT 1
      FROM cartera.t_usuario
      WHERE cuenta = cartera.fn_cuenta_del_usuario()
        AND userid = auth.uid()
        AND es_admin = 1
    )
    OR EXISTS (
      SELECT 1
      FROM cartera.t_menu_usuario
      WHERE cuenta = cartera.fn_cuenta_del_usuario()
        AND userid = auth.uid()
        AND indice = p_indice
        AND CASE p_operacion
          WHEN 'consultar' THEN consultar = 1
          WHEN 'agregar' THEN agregar = 1
          WHEN 'modificar' THEN modificar = 1
          WHEN 'eliminar' THEN eliminar = 1
          WHEN 'anular' THEN anular = 1
          ELSE false
        END
    );
$$;

REVOKE ALL ON FUNCTION cartera.fn_puede(varchar, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_puede(varchar, text) TO authenticated;

-- Hilos de historial: completa secuencia en registro_id.
UPDATE cartera.t_audit_log
   SET registro_id = coalesce(registro_id, '{}'::jsonb) || jsonb_build_object(
     'secuencia',
     coalesce(datos_despues->>'secuencia', datos_antes->>'secuencia')
   )
 WHERE tabla = 't_recibo_caja'
   AND NOT (coalesce(registro_id, '{}'::jsonb) ? 'secuencia')
   AND coalesce(datos_despues->>'secuencia', datos_antes->>'secuencia') IS NOT NULL;

UPDATE cartera.t_audit_log a
   SET registro_id = coalesce(a.registro_id, '{}'::jsonb) || jsonb_build_object('secuencia', r.secuencia)
  FROM cartera.t_recibo_caja r
 WHERE a.tabla = 't_recibo_caja'
   AND a.cuenta = r.cuenta
   AND (a.registro_id->>'empresa')::integer = r.empresa
   AND (a.registro_id->>'proyecto')::integer = r.proyecto
   AND a.registro_id->>'serie' = r.serie
   AND (a.registro_id->>'numero')::bigint = r.numero
   AND NOT (coalesce(a.registro_id, '{}'::jsonb) ? 'secuencia');
