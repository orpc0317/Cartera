-- Pago de cuotas: t_plan_pago ya no tiene fecha_modifico.
-- La columna se llama modifico_fecha. Lo mismo en t_promesa
-- (agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha).
-- Las funciones del pago se crearon antes de ese cambio y siguen
-- con los nombres viejos. Este script las reescribe en el sitio.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo una vez.
-- Volver a ejecutarlo no cambia nada: ya no queda el nombre viejo.

DO $do$
DECLARE
  r record;
  v_def text;
  v_nueva text;
  v_n integer := 0;
BEGIN
  FOR r IN
    SELECT p.oid, p.proname
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'cartera'
       AND p.proname IN (
         'fn_registrar_pago_cuotas',
         'fn_registrar_pago_cuotas_base',
         'fn_aplicar_pago_plan'
       )
       AND pg_get_functiondef(p.oid) LIKE '%fecha_modifico%'
  LOOP
    v_def := pg_get_functiondef(r.oid);
    v_nueva := replace(v_def, 'usuario_agrego', 'agrego_usuario');
    v_nueva := replace(v_nueva, 'fecha_agrego', 'agrego_fecha');
    v_nueva := replace(v_nueva, 'usuario_modifico', 'modifico_usuario');
    v_nueva := replace(v_nueva, 'fecha_modifico', 'modifico_fecha');
    IF v_nueva = v_def THEN
      RAISE EXCEPTION 'No se pudo renombrar las columnas en %.', r.proname;
    END IF;
    EXECUTE v_nueva;
    v_n := v_n + 1;
    RAISE NOTICE 'Actualizada %', r.proname;
  END LOOP;

  IF EXISTS (
    SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'cartera'
       AND p.proname IN (
         'fn_registrar_pago_cuotas',
         'fn_registrar_pago_cuotas_base',
         'fn_aplicar_pago_plan'
       )
       AND pg_get_functiondef(p.oid) LIKE '%fecha_modifico%'
  ) THEN
    RAISE EXCEPTION 'Sigue quedando fecha_modifico en una función del pago.';
  END IF;

  IF v_n = 0 THEN
    RAISE NOTICE 'Las funciones del pago ya usan modifico_fecha.';
  END IF;
END
$do$;
