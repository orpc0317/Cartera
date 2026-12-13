-- Pago de cuotas: el historial queda en la misma transacción del recibo.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo una vez.
--
-- La lógica del pago no se reescribe. La función actual pasa a llamarse
-- fn_registrar_pago_cuotas_base. El nombre que ya usa la aplicación queda
-- como envoltura: llama a la base y, si hay número de recibo, graba
-- t_audit_log (operacion INSERT, tabla t_recibo_caja).
-- Si el historial falla, el recibo tampoco queda.
--
-- Volver a ejecutar este script se detiene: la base ya existe.

DO $do$
DECLARE
  v_oid oid;
  v_args text;
  v_identity text;
  v_ret text;
  v_call text;
  v_sql text;
  v_names text[];
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'cartera'
       AND p.proname = 'fn_registrar_pago_cuotas_base'
  ) THEN
    RAISE EXCEPTION 'fn_registrar_pago_cuotas ya incluye el historial. No vuelvas a correr este script.';
  END IF;

  SELECT p.oid
    INTO v_oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'cartera'
     AND p.proname = 'fn_registrar_pago_cuotas';

  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'No existe cartera.fn_registrar_pago_cuotas.';
  END IF;

  IF (
    SELECT count(*)
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'cartera'
       AND p.proname = 'fn_registrar_pago_cuotas'
  ) > 1 THEN
    RAISE EXCEPTION 'Hay más de una función fn_registrar_pago_cuotas.';
  END IF;

  SELECT pg_get_function_arguments(v_oid),
         pg_get_function_identity_arguments(v_oid),
         pg_get_function_result(v_oid),
         p.proargnames
    INTO v_args, v_identity, v_ret, v_names
    FROM pg_proc p
   WHERE p.oid = v_oid;

  IF v_ret NOT IN ('jsonb', 'json') THEN
    RAISE EXCEPTION 'fn_registrar_pago_cuotas devuelve %. Este script espera json o jsonb.', v_ret;
  END IF;

  IF v_names IS NULL
     OR NOT (v_names @> ARRAY['p_cuenta', 'p_empresa', 'p_proyecto', 'p_serie', 'p_usuario']::text[]) THEN
    RAISE EXCEPTION 'La función no tiene los parámetros p_cuenta, p_empresa, p_proyecto, p_serie y p_usuario.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_proc p
     WHERE p.oid = v_oid
       AND p.proargmodes IS NOT NULL
       AND EXISTS (SELECT 1 FROM unnest(p.proargmodes) m WHERE m <> 'i')
  ) THEN
    RAISE EXCEPTION 'La función tiene parámetros que no son de entrada.';
  END IF;

  SELECT string_agg(quote_ident(nombre), ', ' ORDER BY ord)
    INTO v_call
    FROM unnest(v_names) WITH ORDINALITY AS u(nombre, ord);

  EXECUTE format(
    'ALTER FUNCTION cartera.fn_registrar_pago_cuotas(%s) RENAME TO fn_registrar_pago_cuotas_base',
    v_identity
  );

  v_sql := format($fmt$
CREATE FUNCTION cartera.fn_registrar_pago_cuotas(%s)
RETURNS %s
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $fn$
declare
  v_result %s;
  v_numero bigint;
  v_despues jsonb;
  v_usuario_email text;
  v_usuario_nombre text;
begin
  v_result := cartera.fn_registrar_pago_cuotas_base(%s);

  v_numero := nullif(v_result->>'numero_recibo', '')::bigint;
  if v_numero is not null and v_numero <> 0 then
    begin
      select au.email
        into v_usuario_email
        from auth.users au
       where au.id = p_usuario;
    exception when others then
      v_usuario_email := null;
    end;

    select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
      into v_usuario_nombre
      from cartera.t_usuario tu
     where tu.cuenta = p_cuenta
       and tu.userid = p_usuario;

    select to_jsonb(r)
      into v_despues
      from cartera.t_recibo_caja r
     where r.cuenta = p_cuenta
       and r.empresa = p_empresa
       and r.proyecto = p_proyecto
       and r.serie = p_serie
       and r.numero = v_numero;

    if v_despues is null then
      raise exception 'No se pudo leer el recibo para el historial.';
    end if;

    insert into cartera.t_audit_log (
      tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
      usuario_id, usuario_email, usuario_nombre
    ) values (
      't_recibo_caja',
      'INSERT',
      p_cuenta,
      jsonb_build_object(
        'empresa', p_empresa,
        'proyecto', p_proyecto,
        'serie', p_serie,
        'numero', v_numero
      ),
      null,
      v_despues,
      p_usuario,
      v_usuario_email,
      v_usuario_nombre
    );
  end if;

  return v_result;
end;
$fn$
$fmt$, v_args, v_ret, v_ret, v_call);

  EXECUTE v_sql;

  EXECUTE format(
    'REVOKE EXECUTE ON FUNCTION cartera.fn_registrar_pago_cuotas(%s) FROM PUBLIC',
    v_identity
  );
  EXECUTE format(
    'GRANT EXECUTE ON FUNCTION cartera.fn_registrar_pago_cuotas(%s) TO service_role',
    v_identity
  );
  EXECUTE format(
    'REVOKE EXECUTE ON FUNCTION cartera.fn_registrar_pago_cuotas_base(%s) FROM PUBLIC',
    v_identity
  );
  EXECUTE format(
    'GRANT EXECUTE ON FUNCTION cartera.fn_registrar_pago_cuotas_base(%s) TO service_role',
    v_identity
  );

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE format(
      'REVOKE ALL ON FUNCTION cartera.fn_registrar_pago_cuotas(%s) FROM anon',
      v_identity
    );
    EXECUTE format(
      'REVOKE ALL ON FUNCTION cartera.fn_registrar_pago_cuotas_base(%s) FROM anon',
      v_identity
    );
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE format(
      'REVOKE ALL ON FUNCTION cartera.fn_registrar_pago_cuotas(%s) FROM authenticated',
      v_identity
    );
    EXECUTE format(
      'REVOKE ALL ON FUNCTION cartera.fn_registrar_pago_cuotas_base(%s) FROM authenticated',
      v_identity
    );
  END IF;
END
$do$;
