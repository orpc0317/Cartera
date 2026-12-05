-- Actualiza una promesa y deja el historial del encabezado en la misma transacción.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Si cualquier paso falla, no se graba nada.
-- La pantalla llama a cartera.fn_actualizar_promesa.
--
--   1. Bloquea la promesa y compara modifico_fecha
--   2. UPDATE del encabezado: referencia, observacion, estado
--   3. Reemplaza t_promesa_otros con fn_actualizar_promesa_otros
--   4. INSERT t_audit_log solo si cambió el encabezado
--
-- La mora, el plan de pagos y t_promesa_parametros no se tocan.
-- La columna de bloqueo es modifico_fecha (timestamptz).

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_promesa(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_numero bigint,
  p_referencia character varying,
  p_observacion character varying,
  p_estado smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid,
  p_otros jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_promesa_row    cartera.t_promesa%rowtype;
  v_antes          jsonb;
  v_despues        jsonb;
  v_otros_result   jsonb;
  v_usuario_email  text;
  v_usuario_nombre text;
  v_cambio         boolean;
begin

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

  select * into v_promesa_row
  from cartera.t_promesa
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_numero
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Promesa no encontrada.');
  end if;

  if v_promesa_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error',
      'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  v_antes := to_jsonb(v_promesa_row);
  v_cambio := v_promesa_row.referencia is distinct from p_referencia
    or v_promesa_row.observacion is distinct from p_observacion
    or v_promesa_row.estado is distinct from p_estado;

  update cartera.t_promesa
  set referencia = p_referencia,
      observacion = p_observacion,
      estado = p_estado,
      modifico_usuario = p_usuario,
      modifico_fecha = now()
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_numero
    and modifico_fecha = p_modifico_fecha
  returning * into v_promesa_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  v_despues := to_jsonb(v_promesa_row);

  v_otros_result := cartera.fn_actualizar_promesa_otros(
    p_cuenta, p_empresa, p_proyecto, p_numero, p_otros
  );
  if not coalesce((v_otros_result->>'ok')::boolean, false) then
    raise exception '%', coalesce(v_otros_result->>'error', 'No se pudo actualizar el detalle de otros ingresos.');
  end if;

  if v_cambio then
    insert into cartera.t_audit_log (
      tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
      usuario_id, usuario_email, usuario_nombre
    ) values (
      't_promesa',
      'UPDATE',
      p_cuenta,
      jsonb_build_object(
        'empresa', p_empresa,
        'proyecto', p_proyecto,
        'numero', p_numero
      ),
      v_antes,
      v_despues,
      p_usuario,
      v_usuario_email,
      v_usuario_nombre
    );
  end if;

  return jsonb_build_object('ok', true, 'promesa', v_despues);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);

end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_promesa(
  character varying, integer, integer, bigint, character varying, character varying,
  smallint, timestamp with time zone, uuid, jsonb
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_promesa(
  character varying, integer, integer, bigint, character varying, character varying,
  smallint, timestamp with time zone, uuid, jsonb
) TO service_role;
