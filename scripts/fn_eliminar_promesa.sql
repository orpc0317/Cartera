-- Elimina una promesa y suelta todo lo que quedó amarrado a ella.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Si cualquier paso falla, no se graba nada.
-- La pantalla llama a cartera.fn_eliminar_promesa.
--
--   1. Bloquea la promesa. Si no existe, otro usuario ya la eliminó.
--   2. Compara modifico_fecha. Si cambió, no borra.
--   3. Bloquea t_recibo_caja en SHARE para que un pago no confirme
--      un recibo mientras se borra el plan. Si ya hay uno, no borra.
--   4. Borra plan de otros, plan de pagos, otros, parámetros y documentos.
--   5. Libera el lote (promesa = 0).
--   6. Borra el encabezado.
--   7. INSERT t_audit_log del encabezado. datos_despues guarda el comentario.
--
-- La columna de bloqueo es modifico_fecha (timestamptz).
-- t_audit_log anterior se conserva: es el historial, no un saldo de la promesa.

DROP FUNCTION IF EXISTS cartera.fn_eliminar_promesa(
  character varying, integer, integer, bigint, timestamp with time zone, uuid
);

CREATE OR REPLACE FUNCTION cartera.fn_eliminar_promesa(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_numero bigint,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_promesa_row    cartera.t_promesa%rowtype;
  v_antes          jsonb;
  v_comentario     character varying;
  v_archivos       jsonb;
  v_usuario_email  text;
  v_usuario_nombre text;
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
    return jsonb_build_object('ok', false, 'error',
      'Esta promesa ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_promesa_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error',
      'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;

  -- SHARE espera a que termine un insert de recibo en curso y no deja
  -- confirmar otro hasta que esta función cierre. Un SELECT suelto no
  -- alcanza: el pago podría grabar el recibo entre el conteo y el borrado del plan.
  lock table cartera.t_recibo_caja in share mode;

  perform 1
  from cartera.t_recibo_caja
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_numero
  for update;

  if found then
    return jsonb_build_object('ok', false, 'error',
      'No se puede eliminar esta promesa porque tiene recibos caja asociados.');
  end if;

  perform 1
  from cartera.t_lote
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_numero
  for update;

  select coalesce(jsonb_agg(d.archivo_path), '[]'::jsonb)
    into v_archivos
  from cartera.t_promesa_documentos d
  where d.cuenta = p_cuenta
    and d.empresa = p_empresa
    and d.proyecto = p_proyecto
    and d.promesa = p_numero
    and d.archivo_path is not null;

  v_antes := to_jsonb(v_promesa_row);

  delete from cartera.t_plan_otros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_numero;

  delete from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_numero;

  delete from cartera.t_promesa_otros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_numero;

  delete from cartera.t_promesa_parametros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_numero;

  delete from cartera.t_promesa_documentos
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_numero;

  update cartera.t_lote
  set promesa = 0,
      modifico_usuario = p_usuario,
      modifico_fecha = now()
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_numero;

  delete from cartera.t_promesa
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_numero
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_promesa',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', v_promesa_row.empresa,
      'proyecto', v_promesa_row.proyecto,
      'numero', v_promesa_row.numero
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'archivos', v_archivos);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);

end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_promesa(
  character varying, integer, integer, bigint, timestamp with time zone, character varying, uuid
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_promesa(
  character varying, integer, integer, bigint, timestamp with time zone, character varying, uuid
) TO service_role;
