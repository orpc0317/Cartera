-- Bajas de catálogo y de transacción bancaria.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Cada función es todo o nada: si un paso falla, no se graba nada.
-- La pantalla llama a cartera.fn_eliminar_<entidad> con service_role.
--
-- El nombre de la fecha no se unifica aquí.
-- Catálogos comparan modifico_fecha. El lote usa timestamp sin zona.
-- La transacción bancaria compara fecha_modifico.
-- Tasa de cambio y documento de promesa no tienen esa columna.
--
-- fn_eliminar_promesa no se toca: ya es la plantilla.


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_banco(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_banco%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_banco
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este banco ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_cuenta_bancaria where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and banco = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este banco porque tiene cuentas bancarias asociadas.');
  end if;

  if exists (select 1 from cartera.t_recibo_caja where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and banco = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este banco porque tiene recibos de caja asociados.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_banco
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_banco',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_banco(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_banco(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_cliente(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_cliente%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_cliente
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este cliente ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_promesa where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and cliente = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este cliente porque tiene promesas asociadas.');
  end if;

  if exists (select 1 from cartera.t_recibo_caja where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and cliente = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este cliente porque tiene recibos asociados.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_cliente
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_cliente',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_cliente(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_cliente(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_cobrador(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_cobrador%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_cobrador
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este cobrador ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_recibo_caja where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and cobrador = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este cobrador porque tiene recibos de caja asociados.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_cobrador
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_cobrador',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_cobrador(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_cobrador(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_coordinador(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_coordinador%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_coordinador
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este coordinador ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_vendedor where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and coordinador = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este coordinador porque tiene vendedores asociados.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_coordinador
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_coordinador',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_coordinador(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_coordinador(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_cuenta_bancaria(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_cuenta_bancaria%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
  v_usuario_nombre text;
  v_dependencias integer;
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

  select * into v_row
    from cartera.t_cuenta_bancaria
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta cuenta bancaria ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  select count(*)::integer into v_dependencias
    from cartera.t_transaccion_bancaria where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and cuenta_bancaria = p_codigo;
  if v_dependencias > 0 then
    return jsonb_build_object('ok', false, 'error',
      'No se puede eliminar: la cuenta tiene ' || v_dependencias::text || ' transaccion(es) registrada(s).');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_cuenta_bancaria
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_cuenta_bancaria',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_cuenta_bancaria(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_cuenta_bancaria(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_empresa(
  p_cuenta character varying,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_empresa%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_empresa
   where cuenta = p_cuenta
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta empresa ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_proyecto where cuenta = p_cuenta and empresa = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar esta empresa porque tiene proyectos asociados.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_empresa
   where cuenta = p_cuenta
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_empresa',
    'DELETE',
    p_cuenta,
    jsonb_build_object('codigo', p_codigo),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_empresa(character varying, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_empresa(character varying, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_fase(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_fase%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_fase
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta fase ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_manzana where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and fase = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar esta fase porque tiene manzanas asociadas.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_fase
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_fase',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_fase(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_fase(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_gface(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_gface%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_gface
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este GFACE ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  v_antes := to_jsonb(v_row) - 'token' - 'certificado_contrasena';

  delete from cartera.t_gface
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_gface',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_gface(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_gface(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_lote(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_fase integer,
  p_manzana character varying,
  p_codigo character varying,
  p_modifico_fecha timestamp without time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_lote%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_lote
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and fase = p_fase
     and manzana = p_manzana
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este lote ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_promesa where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and fase = p_fase and manzana = p_manzana and lote = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este lote porque tiene promesas asociadas.');
  end if;

  if exists (select 1 from cartera.t_reserva where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and fase = p_fase and manzana = p_manzana and lote = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este lote porque tiene reservas asociadas.');
  end if;

  if exists (select 1 from cartera.t_recibo_caja where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and fase = p_fase and manzana = p_manzana and lote = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este lote porque tiene recibos asociados.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_lote
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and fase = p_fase
     and manzana = p_manzana
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_lote',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'fase', p_fase,
      'manzana', p_manzana,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_lote(character varying, integer, integer, integer, character varying, character varying, timestamp without time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_lote(character varying, integer, integer, integer, character varying, character varying, timestamp without time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_manzana(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_fase integer,
  p_codigo character varying,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_manzana%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_manzana
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and fase = p_fase
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta manzana ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  v_antes := to_jsonb(v_row);

  delete from cartera.t_manzana
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and fase = p_fase
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_manzana',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'fase', p_fase,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_manzana(character varying, integer, integer, integer, character varying, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_manzana(character varying, integer, integer, integer, character varying, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_serie_factura(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_serie character varying,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_serie_factura%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_serie_factura
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and serie = p_serie
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta serie de facturas ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_serie_recibo where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and serie_factura = p_serie) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar esta serie porque tiene series de recibos asociadas.');
  end if;

  if exists (select 1 from cartera.t_factura where empresa = p_empresa and proyecto = p_proyecto and serie = p_serie) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar esta serie porque tiene facturas asociadas.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_serie_factura
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and serie = p_serie
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_serie_factura',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'serie', p_serie
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_serie_factura(character varying, integer, integer, character varying, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_serie_factura(character varying, integer, integer, character varying, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_serie_recibo(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_serie character varying,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_serie_recibo%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_serie_recibo
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and serie = p_serie
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta serie de recibos ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_recibo_caja where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and serie = p_serie) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar esta serie porque tiene recibos de caja asociados.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_serie_recibo
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and serie = p_serie
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_serie_recibo',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'serie', p_serie
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_serie_recibo(character varying, integer, integer, character varying, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_serie_recibo(character varying, integer, integer, character varying, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_supervisor(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_supervisor%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_supervisor
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este supervisor ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_vendedor where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and supervisor = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este supervisor porque tiene vendedores asociados.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_supervisor
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_supervisor',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_supervisor(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_supervisor(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_tipo_documento(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_tipo_documento%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_tipo_documento
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este tipo de documento ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  v_antes := to_jsonb(v_row);

  delete from cartera.t_tipo_documento
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_tipo_documento',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_tipo_documento(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_tipo_documento(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_tipo_ingreso(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_tipo_ingreso%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_tipo_ingreso
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este tipo de ingreso ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_recibo_caja where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and tipo_ingreso = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este tipo ingreso porque tiene recibos asociados.');
  end if;

  if exists (select 1 from cartera.t_promesa_otros where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and tipo_otros = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este tipo ingreso porque tiene promesas asociadas.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_tipo_ingreso
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_tipo_ingreso',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_tipo_ingreso(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_tipo_ingreso(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_vendedor(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_vendedor%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_vendedor
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este vendedor ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_row.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_promesa where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and vendedor = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este vendedor porque tiene promesas asociadas.');
  end if;

  if exists (select 1 from cartera.t_reserva where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and vendedor = p_codigo) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar este vendedor porque tiene reservas asociadas.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_vendedor
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and codigo = p_codigo
    and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_vendedor',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'codigo', p_codigo
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_vendedor(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_vendedor(character varying, integer, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_tasa_cambio(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_moneda character varying,
  p_fecha date,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_moneda_tasa_cambio%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_row
    from cartera.t_moneda_tasa_cambio
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and moneda = p_moneda
     and fecha = p_fecha
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta tasa ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;


  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;


  if exists (select 1 from cartera.t_recibo_caja where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto and moneda = p_moneda and fecha >= p_fecha) then
    return jsonb_build_object('ok', false, 'error', 'No se puede eliminar esta tasa porque hay recibos de caja registrados en esa fecha o posterior.');
  end if;

  v_antes := to_jsonb(v_row);

  delete from cartera.t_moneda_tasa_cambio
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and moneda = p_moneda
     and fecha = p_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_moneda_tasa_cambio',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'moneda', p_moneda,
      'fecha', p_fecha
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_tasa_cambio(character varying, integer, integer, character varying, date, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_tasa_cambio(character varying, integer, integer, character varying, date, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_promesa_documento(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_secuencia integer,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_promesa_documentos%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
  v_usuario_nombre text;
  v_archivo text;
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

  select * into v_row
    from cartera.t_promesa_documentos
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and promesa = p_promesa
     and secuencia = p_secuencia
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'El documento ya no existe.');
  end if;

  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;

  v_antes := to_jsonb(v_row);
  v_archivo := v_row.archivo_path;

  delete from cartera.t_promesa_documentos
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and promesa = p_promesa
     and secuencia = p_secuencia;

  if not found then
    raise exception 'El documento ya no existe.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_promesa_documentos',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'promesa', p_promesa,
      'secuencia', p_secuencia
    ),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'archivo', v_archivo);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_promesa_documento(character varying, integer, integer, bigint, integer, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_promesa_documento(character varying, integer, integer, bigint, integer, character varying, uuid) TO service_role;


CREATE OR REPLACE FUNCTION cartera.fn_eliminar_proyecto(
  p_cuenta character varying,
  p_empresa integer,
  p_codigo integer,
  p_modifico_fecha timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_proyecto cartera.t_proyecto%rowtype;
  v_tasa cartera.t_moneda_tasa_cambio%rowtype;
  v_moneda cartera.t_proyecto_moneda%rowtype;
  v_antes jsonb;
  v_comentario character varying;
  v_usuario_email text;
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

  select * into v_proyecto
    from cartera.t_proyecto
   where cuenta = p_cuenta
     and empresa = p_empresa
     and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error',
      'Este proyecto ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_proyecto.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;

  if exists (
    select 1 from cartera.t_fase
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_codigo
  ) then
    return jsonb_build_object('ok', false, 'error',
      'No se puede eliminar: el proyecto tiene fases registradas.');
  end if;
  if exists (
    select 1 from cartera.t_serie_recibo
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_codigo
  ) then
    return jsonb_build_object('ok', false, 'error',
      'No se puede eliminar: el proyecto tiene series de recibos registradas.');
  end if;
  if exists (
    select 1 from cartera.t_cuenta_bancaria
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_codigo
  ) then
    return jsonb_build_object('ok', false, 'error',
      'No se puede eliminar: el proyecto tiene cuentas bancarias registradas.');
  end if;
  if exists (
    select 1 from cartera.t_supervisor
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_codigo
  ) then
    return jsonb_build_object('ok', false, 'error',
      'No se puede eliminar: el proyecto tiene supervisores registrados.');
  end if;
  if exists (
    select 1 from cartera.t_cobrador
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_codigo
  ) then
    return jsonb_build_object('ok', false, 'error',
      'No se puede eliminar: el proyecto tiene cobradores registrados.');
  end if;
  if exists (
    select 1 from cartera.t_cliente
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_codigo
  ) then
    return jsonb_build_object('ok', false, 'error',
      'No se puede eliminar: el proyecto tiene clientes registrados.');
  end if;
  if exists (
    select 1 from cartera.t_promesa
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_codigo
  ) then
    return jsonb_build_object('ok', false, 'error',
      'No se puede eliminar: el proyecto tiene promesas de venta registradas.');
  end if;

  for v_tasa in
    select * from cartera.t_moneda_tasa_cambio
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_codigo
     for update
  loop
    delete from cartera.t_moneda_tasa_cambio
     where cuenta = v_tasa.cuenta
       and empresa = v_tasa.empresa
       and proyecto = v_tasa.proyecto
       and moneda = v_tasa.moneda
       and fecha = v_tasa.fecha;
    insert into cartera.t_audit_log (
      tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
      usuario_id, usuario_email, usuario_nombre
    ) values (
      't_moneda_tasa_cambio', 'DELETE', p_cuenta,
      jsonb_build_object(
        'empresa', v_tasa.empresa,
        'proyecto', v_tasa.proyecto,
        'moneda', v_tasa.moneda,
        'fecha', v_tasa.fecha
      ),
      to_jsonb(v_tasa),
      null,
      p_usuario, v_usuario_email, v_usuario_nombre
    );
  end loop;

  for v_moneda in
    select * from cartera.t_proyecto_moneda
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_codigo
     for update
  loop
    delete from cartera.t_proyecto_moneda
     where cuenta = v_moneda.cuenta
       and empresa = v_moneda.empresa
       and proyecto = v_moneda.proyecto
       and moneda = v_moneda.moneda;
    insert into cartera.t_audit_log (
      tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
      usuario_id, usuario_email, usuario_nombre
    ) values (
      't_proyecto_moneda', 'DELETE', p_cuenta,
      jsonb_build_object(
        'empresa', v_moneda.empresa,
        'proyecto', v_moneda.proyecto,
        'moneda', v_moneda.moneda
      ),
      to_jsonb(v_moneda),
      null,
      p_usuario, v_usuario_email, v_usuario_nombre
    );
  end loop;

  v_antes := to_jsonb(v_proyecto);

  delete from cartera.t_proyecto
   where cuenta = p_cuenta
     and empresa = p_empresa
     and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_proyecto', 'DELETE', p_cuenta,
    jsonb_build_object('empresa', p_empresa, 'codigo', p_codigo),
    v_antes,
    jsonb_build_object('comentario', v_comentario),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_proyecto(character varying, integer, integer, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_proyecto(character varying, integer, integer, timestamp with time zone, character varying, uuid) TO service_role;


DROP FUNCTION IF EXISTS cartera.fn_eliminar_transaccion_bancaria(
  character varying, integer, integer, integer, character varying, timestamp with time zone, uuid, text, text
);

CREATE OR REPLACE FUNCTION cartera.fn_eliminar_transaccion_bancaria(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_cuenta_bancaria integer,
  p_numero_transaccion character varying,
  p_fecha_modifico timestamp with time zone,
  p_comentario character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_transaccion_bancaria%rowtype;
  v_comentario character varying;
  v_usuario_email text;
  v_usuario_nombre text;
  v_estado_antes text;
  v_serie character varying;
  v_numero bigint;
  v_secuencia timestamp with time zone;
  v_cuenta_deposito integer;
  v_transaccion_bancaria character varying;
  v_cuenta_deposito_despues integer;
  v_transaccion_bancaria_despues character varying;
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

  select * into v_row
    from cartera.t_transaccion_bancaria
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and cuenta_bancaria = p_cuenta_bancaria
     and numero_transaccion = p_numero_transaccion
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Transacción no encontrada.');
  end if;

  if v_row.fecha_modifico is distinct from p_fecha_modifico then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    return jsonb_build_object('ok', false, 'error', 'El comentario es obligatorio.');
  end if;
  if char_length(v_comentario) > 255 then
    return jsonb_build_object('ok', false, 'error', 'El comentario no puede tener mas de 255 caracteres.');
  end if;

  if v_row.en_circulacion = 2 then
    return jsonb_build_object('ok', false, 'error',
      'La transacción está conciliada y no se puede eliminar.');
  end if;

  v_estado_antes := case v_row.estado
    when 1 then 'Operada'
    when 2 then 'Anulada'
    else v_row.estado::text
  end;

  for v_serie, v_numero, v_cuenta_deposito, v_transaccion_bancaria, v_secuencia in
    select serie, numero, cuenta_deposito, transaccion_bancaria, secuencia
      from cartera.t_recibo_caja
     where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto
       and transaccion_bancaria = p_numero_transaccion
       and cuenta_deposito in (p_cuenta_bancaria, 0)
     for update
  loop
    update cartera.t_recibo_caja
       set cuenta_deposito = 0,
           transaccion_bancaria = null,
           modifico_usuario = p_usuario,
           modifico_fecha = now()
     where cuenta = p_cuenta
       and empresa = p_empresa
       and proyecto = p_proyecto
       and serie = v_serie
       and numero = v_numero
    returning cuenta_deposito, transaccion_bancaria
      into v_cuenta_deposito_despues, v_transaccion_bancaria_despues;

    insert into cartera.t_audit_log (
      tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
      usuario_id, usuario_email, usuario_nombre
    ) values (
      't_recibo_caja',
      'UPDATE',
      p_cuenta,
      jsonb_build_object(
        'empresa', p_empresa,
        'proyecto', p_proyecto,
        'serie', v_serie,
        'numero', v_numero,
        'secuencia', v_secuencia
      ),
      jsonb_build_object(
        'cuenta_deposito', v_cuenta_deposito,
        'transaccion_bancaria', v_transaccion_bancaria,
        'boleta_deposito', v_row.numero_documento
      ),
      jsonb_build_object(
        'cuenta_deposito', v_cuenta_deposito_despues,
        'transaccion_bancaria', v_transaccion_bancaria_despues,
        'boleta_deposito', null
      ),
      p_usuario,
      v_usuario_email,
      v_usuario_nombre
    );
  end loop;

  delete from cartera.t_transaccion_bancaria
   where cuenta = p_cuenta
     and empresa = p_empresa
     and proyecto = p_proyecto
     and cuenta_bancaria = p_cuenta_bancaria
     and numero_transaccion = p_numero_transaccion
     and fecha_modifico = p_fecha_modifico;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_transaccion_bancaria',
    'DELETE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'cuenta_bancaria', p_cuenta_bancaria,
      'numero_transaccion', p_numero_transaccion
    ),
    jsonb_build_object('estado', v_estado_antes, 'numero_documento', v_row.numero_documento),
    jsonb_build_object('comentario', v_comentario),
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true);

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_eliminar_transaccion_bancaria(character varying, integer, integer, integer, character varying, timestamp with time zone, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_eliminar_transaccion_bancaria(character varying, integer, integer, integer, character varying, timestamp with time zone, character varying, uuid) TO service_role;

