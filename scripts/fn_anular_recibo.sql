-- Anula un recibo de caja y rearma el Plan de Pagos sin ese pago.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Antes: scripts/permiso_anular.sql y scripts/fn_armar_estado_cuenta.sql.
-- La pantalla llama a cartera.fn_anular_recibo.
--
--   1. Bloquea la promesa y despues el recibo. El mismo orden que el pago de cuotas.
--   2. Compara modifico_fecha. Si cambio, no anula.
--   3. El recibo no puede estar anulado. La promesa debe estar vigente o pagada.
--   4. Si el recibo sigue ligado a una transaccion bancaria, no anula.
--   5. estado = 99. El comentario se concatena a observaciones.
--   6. Rearma el plan. Los recibos con estado 99 no se aplican.
--   7. INSERT t_audit_log. registro_id incluye secuencia.

DROP FUNCTION IF EXISTS cartera.fn_anular_recibo(
  character varying, integer, integer, character varying, bigint, timestamp with time zone, character varying, uuid
);

CREATE OR REPLACE FUNCTION cartera.fn_anular_recibo(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_serie character varying,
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
  v_recibo_row       cartera.t_recibo_caja%rowtype;
  v_despues_row      cartera.t_recibo_caja%rowtype;
  v_promesa          bigint;
  v_estado_promesa   smallint;
  v_antes            jsonb;
  v_despues          jsonb;
  v_comentario       character varying;
  v_observaciones    character varying;
  v_max_observacion  integer;
  v_usuario_email    text;
  v_usuario_nombre   text;
  v_plan             jsonb;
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

  select promesa
    into v_promesa
    from cartera.t_recibo_caja
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and serie = p_serie
     and numero = p_numero;

  if not found then
    return jsonb_build_object('ok', false, 'error',
      'Este recibo ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if coalesce(v_promesa, 0) > 0 then
    select estado
      into v_estado_promesa
      from cartera.t_promesa
     where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto
       and numero = v_promesa
     for update;

    if not found then
      return jsonb_build_object('ok', false, 'error', 'Promesa no encontrada.');
    end if;
  end if;

  select * into v_recibo_row
    from cartera.t_recibo_caja
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and serie = p_serie
     and numero = p_numero
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error',
      'Este recibo ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_recibo_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error',
      'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El motivo de la anulacion es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;

  if v_recibo_row.estado = 99 then
    return jsonb_build_object('ok', false, 'error', 'El recibo ya esta anulado.');
  end if;

  if coalesce(v_recibo_row.promesa, 0) = 0 then
    return jsonb_build_object('ok', false, 'error', 'La promesa debe estar vigente o pagada.');
  end if;

  if v_recibo_row.promesa is distinct from v_promesa then
    return jsonb_build_object('ok', false, 'error',
      'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  if v_estado_promesa is distinct from 1 and v_estado_promesa is distinct from 2 then
    return jsonb_build_object('ok', false, 'error', 'La promesa debe estar vigente o pagada.');
  end if;

  if v_recibo_row.transaccion_bancaria is not null and btrim(v_recibo_row.transaccion_bancaria) <> '' then
    return jsonb_build_object('ok', false, 'error',
      'Este recibo tiene una transaccion bancaria asociada. Anula primero esa transaccion.');
  end if;

  if v_recibo_row.observaciones is not null and btrim(v_recibo_row.observaciones) <> '' then
    v_observaciones := btrim(v_recibo_row.observaciones) || '; ' || v_comentario;
  else
    v_observaciones := v_comentario;
  end if;

  select c.character_maximum_length
    into v_max_observacion
    from information_schema.columns c
   where c.table_schema = 'cartera'
     and c.table_name = 't_recibo_caja'
     and c.column_name = 'observaciones';

  if v_max_observacion is not null and char_length(v_observaciones) > v_max_observacion then
    return jsonb_build_object('ok', false, 'error',
      'La observacion admite como maximo ' || v_max_observacion::text || ' caracteres.');
  end if;

  v_antes := to_jsonb(v_recibo_row);

  update cartera.t_recibo_caja
     set estado = 99,
         observaciones = v_observaciones,
         modifico_usuario = p_usuario,
         modifico_fecha = now()
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and serie = p_serie
     and numero = p_numero
     and modifico_fecha = p_modifico_fecha
  returning * into v_despues_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  v_plan := cartera.fn_armar_estado_cuenta(
    p_cuenta, p_empresa, p_proyecto, v_recibo_row.promesa, v_recibo_row.fecha
  );
  if coalesce((v_plan->>'ok')::boolean, false) is not true then
    raise exception '%', coalesce(v_plan->>'error', 'No se pudo rearmar el plan de pagos.');
  end if;

  v_despues := to_jsonb(v_despues_row) || jsonb_build_object('comentario', v_comentario);

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_recibo_caja',
    'UPDATE',
    p_cuenta,
    jsonb_build_object(
      'empresa', v_recibo_row.empresa,
      'proyecto', v_recibo_row.proyecto,
      'serie', v_recibo_row.serie,
      'numero', v_recibo_row.numero,
      'secuencia', v_recibo_row.secuencia
    ),
    v_antes,
    v_despues,
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);

end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_anular_recibo(
  character varying, integer, integer, character varying, bigint, timestamp with time zone, character varying, uuid
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_anular_recibo(
  character varying, integer, integer, character varying, bigint, timestamp with time zone, character varying, uuid
) TO service_role;
