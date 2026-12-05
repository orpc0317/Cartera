-- Anula una promesa sin borrar lo que quedó amarrado a ella.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Si cualquier paso falla, no se graba nada.
-- La pantalla llama a cartera.fn_anular_promesa.
--
--   1. Bloquea la promesa. Si no existe, otro usuario ya la eliminó.
--   2. Compara modifico_fecha. Si cambió, no anula.
--   3. El comentario es obligatorio (hasta 255).
--   4. UPDATE estado = 99. El comentario se concatena al final de observacion.
--   5. INSERT t_audit_log. datos_despues incluye el comentario de la confirmación.
--
-- Plan de pagos, otros, parámetros, documentos, recibos y el lote no se tocan.
-- La columna de bloqueo es modifico_fecha (timestamptz).

DROP FUNCTION IF EXISTS cartera.fn_anular_promesa(
  character varying, integer, integer, bigint, timestamp with time zone, character varying, uuid
);

CREATE OR REPLACE FUNCTION cartera.fn_anular_promesa(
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
  v_promesa_row      cartera.t_promesa%rowtype;
  v_despues_row      cartera.t_promesa%rowtype;
  v_antes            jsonb;
  v_despues          jsonb;
  v_comentario       character varying;
  v_observacion      character varying;
  v_max_observacion  integer;
  v_usuario_email    text;
  v_usuario_nombre   text;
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
    return jsonb_build_object('ok', false, 'error', 'El motivo de la anulación es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;

  if v_promesa_row.observacion is not null and btrim(v_promesa_row.observacion) <> '' then
    v_observacion := btrim(v_promesa_row.observacion) || '; ' || v_comentario;
  else
    v_observacion := v_comentario;
  end if;

  select c.character_maximum_length
    into v_max_observacion
    from information_schema.columns c
   where c.table_schema = 'cartera'
     and c.table_name = 't_promesa'
     and c.column_name = 'observacion';

  if v_max_observacion is not null and char_length(v_observacion) > v_max_observacion then
    return jsonb_build_object('ok', false, 'error',
      'La observacion admite como maximo ' || v_max_observacion::text || ' caracteres.');
  end if;

  v_antes := to_jsonb(v_promesa_row);

  update cartera.t_promesa
  set estado = 99,
      observacion = v_observacion,
      modifico_usuario = p_usuario,
      modifico_fecha = now()
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_numero
    and modifico_fecha = p_modifico_fecha
  returning * into v_despues_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  v_despues := to_jsonb(v_despues_row) || jsonb_build_object('comentario', v_comentario);

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_promesa',
    'UPDATE',
    p_cuenta,
    jsonb_build_object(
      'empresa', v_promesa_row.empresa,
      'proyecto', v_promesa_row.proyecto,
      'numero', v_promesa_row.numero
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

REVOKE EXECUTE ON FUNCTION cartera.fn_anular_promesa(
  character varying, integer, integer, bigint, timestamp with time zone, character varying, uuid
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_anular_promesa(
  character varying, integer, integer, bigint, timestamp with time zone, character varying, uuid
) TO service_role;
