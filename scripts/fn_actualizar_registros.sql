-- Cambios de catálogo.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Cada función es todo o nada: si un paso falla, no se graba el registro ni el historial.
-- La pantalla llama a cartera.fn_actualizar_<entidad> con service_role.
-- El cambio ya no hace UPDATE desde la aplicación. El historial (operacion UPDATE) queda aquí.
--
-- El candado es el mismo de fn_agregar_*: alta y cambio del mismo proyecto no se pisan.
-- modifico_fecha se compara antes de escribir y otra vez en el WHERE del UPDATE.

-- ---------------------------------------------------------------------------
-- Banco
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_banco(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_nombre character varying,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_banco%rowtype;
  v_row cartera.t_banco%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_banco:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_banco
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este banco ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_banco
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and nombre = p_nombre and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un banco con ese nombre en este proyecto.');
  end if;

  update cartera.t_banco
     set nombre = p_nombre,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_banco', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_banco(character varying, integer, integer, integer, character varying, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_banco(character varying, integer, integer, integer, character varying, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Cliente
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_cliente(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_nombre character varying,
  p_direccion character varying,
  p_direccion_pais character varying,
  p_direccion_departamento character varying,
  p_direccion_municipio character varying,
  p_codigo_postal character varying,
  p_telefono1 character varying,
  p_telefono2 character varying,
  p_correo character varying,
  p_nombre_factura character varying,
  p_identificacion_tributaria character varying,
  p_tipo_identificacion smallint,
  p_regimen_iva smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_cliente%rowtype;
  v_row cartera.t_cliente%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_cliente:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_cliente
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este cliente ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_cliente
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre))
     and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un cliente con ese nombre en este proyecto.');
  end if;

  update cartera.t_cliente
     set nombre = p_nombre,
         direccion = p_direccion,
         direccion_pais = p_direccion_pais,
         direccion_departamento = p_direccion_departamento,
         direccion_municipio = p_direccion_municipio,
         codigo_postal = p_codigo_postal,
         telefono1 = p_telefono1,
         telefono2 = p_telefono2,
         correo = p_correo,
         nombre_factura = p_nombre_factura,
         identificacion_tributaria = p_identificacion_tributaria,
         tipo_identificacion = p_tipo_identificacion,
         regimen_iva = p_regimen_iva,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_cliente', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_cliente(character varying, integer, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_cliente(character varying, integer, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Cobrador
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_cobrador(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_nombre character varying,
  p_activo smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_cobrador%rowtype;
  v_row cartera.t_cobrador%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_cobrador:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_cobrador
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este cobrador ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_cobrador
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre))
     and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un cobrador con ese nombre en este proyecto.');
  end if;

  update cartera.t_cobrador
     set nombre = p_nombre,
         activo = p_activo,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_cobrador', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_cobrador(character varying, integer, integer, integer, character varying, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_cobrador(character varying, integer, integer, integer, character varying, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Coordinador
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_coordinador(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_supervisor integer,
  p_nombre character varying,
  p_activo smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_coordinador%rowtype;
  v_row cartera.t_coordinador%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_coordinador:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_coordinador
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este coordinador ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_coordinador
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre))
     and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un coordinador con ese nombre en este proyecto.');
  end if;

  update cartera.t_coordinador
     set nombre = p_nombre,
         supervisor = coalesce(p_supervisor, 0),
         activo = p_activo,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_coordinador', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_coordinador(character varying, integer, integer, integer, integer, character varying, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_coordinador(character varying, integer, integer, integer, integer, character varying, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Cuenta bancaria
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_cuenta_bancaria(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_banco integer,
  p_numero character varying,
  p_nombre character varying,
  p_moneda character varying,
  p_activo smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_cuenta_bancaria%rowtype;
  v_row cartera.t_cuenta_bancaria%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_cuenta_bancaria:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_cuenta_bancaria
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta cuenta bancaria ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_cuenta_bancaria
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and banco = p_banco and numero = p_numero and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una cuenta bancaria con ese banco y número en este proyecto.');
  end if;

  update cartera.t_cuenta_bancaria
     set numero = p_numero,
         nombre = p_nombre,
         banco = p_banco,
         moneda = p_moneda,
         activo = p_activo,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_cuenta_bancaria', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_cuenta_bancaria(character varying, integer, integer, integer, integer, character varying, character varying, character varying, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_cuenta_bancaria(character varying, integer, integer, integer, integer, character varying, character varying, character varying, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Empresa
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_empresa(
  p_cuenta character varying,
  p_codigo integer,
  p_nombre character varying,
  p_razon_social character varying,
  p_identificacion_tributaria character varying,
  p_direccion_pais character varying,
  p_direccion_departamento character varying,
  p_direccion_municipio character varying,
  p_direccion character varying,
  p_codigo_postal character varying,
  p_regimen_isr smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_empresa%rowtype;
  v_row cartera.t_empresa%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_empresa:' || p_cuenta));

  select * into v_antes
    from cartera.t_empresa
   where cuenta = p_cuenta and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta empresa ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_empresa
   where cuenta = p_cuenta and nombre = p_nombre and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una empresa con ese nombre en esta cuenta.');
  end if;

  update cartera.t_empresa
     set nombre = p_nombre,
         razon_social = p_razon_social,
         identificacion_tributaria = p_identificacion_tributaria,
         direccion_pais = p_direccion_pais,
         direccion_departamento = p_direccion_departamento,
         direccion_municipio = p_direccion_municipio,
         direccion = p_direccion,
         codigo_postal = p_codigo_postal,
         regimen_isr = p_regimen_isr,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_empresa', 'UPDATE', p_cuenta,
    jsonb_build_object('codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_empresa(character varying, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_empresa(character varying, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Fase
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_fase(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_nombre character varying,
  p_medida character varying,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_fase%rowtype;
  v_row cartera.t_fase%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_fase:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_fase
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta fase ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_fase
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and nombre = btrim(p_nombre) and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una fase con ese nombre en este proyecto.');
  end if;

  update cartera.t_fase
     set nombre = btrim(p_nombre),
         medida = p_medida,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_fase', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_fase(character varying, integer, integer, integer, character varying, character varying, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_fase(character varying, integer, integer, integer, character varying, character varying, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- GFACE. El historial no guarda token ni contraseña del certificado.
-- Un secreto vacío conserva el que ya está guardado.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_gface(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_nombre character varying,
  p_requestor character varying,
  p_entity character varying,
  p_user_name character varying,
  p_token character varying,
  p_web_service character varying,
  p_web_service_documento character varying,
  p_certificado_post character varying,
  p_certificado_ruta character varying,
  p_certificado_nombre character varying,
  p_certificado_contrasena character varying,
  p_correo_envio character varying,
  p_correo_copia character varying,
  p_primera_firma smallint,
  p_validar_identificacion smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_gface%rowtype;
  v_row cartera.t_gface%rowtype;
  v_antes_json jsonb;
  v_despues_json jsonb;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_gface:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_gface
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este GFACE ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_gface
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(nombre) = upper(p_nombre)
     and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un certificador con ese nombre en este proyecto.');
  end if;

  update cartera.t_gface
     set nombre = p_nombre,
         requestor = p_requestor,
         entity = p_entity,
         user_name = p_user_name,
         token = case when p_token is null or btrim(p_token) = '' then token else p_token end,
         web_service = p_web_service,
         web_service_documento = p_web_service_documento,
         certificado_post = p_certificado_post,
         certificado_ruta = p_certificado_ruta,
         certificado_nombre = p_certificado_nombre,
         certificado_contrasena = case
           when p_certificado_contrasena is null or btrim(p_certificado_contrasena) = '' then certificado_contrasena
           else p_certificado_contrasena
         end,
         correo_envio = p_correo_envio,
         correo_copia = p_correo_copia,
         primera_firma = p_primera_firma,
         validar_identificacion = p_validar_identificacion,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  v_antes_json := to_jsonb(v_antes) - 'token' - 'certificado_contrasena';
  v_despues_json := to_jsonb(v_row) - 'token' - 'certificado_contrasena';

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_gface', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    v_antes_json, v_despues_json,
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', v_despues_json);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_gface(character varying, integer, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_gface(character varying, integer, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Lote. modifico_fecha es timestamp sin zona horaria.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_lote(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_fase integer,
  p_manzana character varying,
  p_codigo character varying,
  p_moneda character varying,
  p_valor numeric,
  p_extension numeric,
  p_finca character varying,
  p_folio character varying,
  p_libro character varying,
  p_norte character varying,
  p_sur character varying,
  p_este character varying,
  p_oeste character varying,
  p_otro character varying,
  p_modifico_fecha timestamp without time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_lote%rowtype;
  v_row cartera.t_lote%rowtype;
  v_ahora timestamp := clock_timestamp() AT TIME ZONE 'utc';
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;
  if p_moneda is null or btrim(p_moneda) = '' then
    return jsonb_build_object('ok', false, 'error', 'Selecciona la moneda.');
  end if;
  if p_valor is null then
    return jsonb_build_object('ok', false, 'error', 'El precio de venta es requerido.');
  end if;
  if p_extension is null then
    return jsonb_build_object('ok', false, 'error', 'La extension es requerida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext(
    'fn_agregar_lote:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text
    || ':' || p_fase::text || ':' || p_manzana || ':' || p_codigo
  ));

  select * into v_antes
    from cartera.t_lote
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and fase = p_fase and manzana = p_manzana and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este lote ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  update cartera.t_lote
     set moneda = p_moneda,
         valor = p_valor,
         extension = p_extension,
         finca = p_finca,
         folio = p_folio,
         libro = p_libro,
         norte = p_norte,
         sur = p_sur,
         este = p_este,
         oeste = p_oeste,
         otro = p_otro,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and fase = p_fase and manzana = p_manzana and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_lote', 'UPDATE', p_cuenta,
    jsonb_build_object(
      'empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'fase', v_row.fase,
      'manzana', v_row.manzana, 'codigo', v_row.codigo
    ),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_lote(character varying, integer, integer, integer, character varying, character varying, character varying, numeric, numeric, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_lote(character varying, integer, integer, integer, character varying, character varying, character varying, numeric, numeric, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, timestamp without time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Manzana. La llave es el dato: el cambio solo renueva modifico_fecha.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_manzana(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_fase integer,
  p_codigo character varying,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_manzana%rowtype;
  v_row cartera.t_manzana%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext(
    'fn_agregar_manzana:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text
    || ':' || p_fase::text || ':' || p_codigo
  ));

  select * into v_antes
    from cartera.t_manzana
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and fase = p_fase and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta manzana ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  update cartera.t_manzana
     set modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and fase = p_fase and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_manzana', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'fase', v_row.fase, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_manzana(character varying, integer, integer, integer, character varying, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_manzana(character varying, integer, integer, integer, character varying, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Proyecto. La moneda predeterminada no se toca.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_proyecto(
  p_cuenta character varying,
  p_empresa integer,
  p_codigo integer,
  p_nombre character varying,
  p_direccion_pais character varying,
  p_direccion_departamento character varying,
  p_direccion_municipio character varying,
  p_direccion character varying,
  p_codigo_postal character varying,
  p_telefono1 character varying,
  p_telefono2 character varying,
  p_mora_automatica smallint,
  p_fijar_parametros_mora smallint,
  p_forma_mora smallint,
  p_interes_mora numeric,
  p_fijo_mora numeric,
  p_mora_enganche smallint,
  p_dias_gracia integer,
  p_dias_afectos integer,
  p_inicio_calculo_mora date,
  p_calcular_mora_antes smallint,
  p_minimo_mora numeric,
  p_minimo_abono_capital numeric,
  p_inicio_abono_capital_estricto date,
  p_promesa_vencida smallint,
  p_promesa_correlativo smallint,
  p_visibilidad_ventas smallint,
  p_visibilidad_cobros smallint,
  p_logo_url character varying,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_proyecto%rowtype;
  v_row cartera.t_proyecto%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_proyecto:' || p_cuenta || ':' || p_empresa::text));

  select * into v_antes
    from cartera.t_proyecto
   where cuenta = p_cuenta and empresa = p_empresa and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este proyecto ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_proyecto
   where cuenta = p_cuenta and empresa = p_empresa and nombre = p_nombre and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un proyecto con ese nombre en esta empresa.');
  end if;

  update cartera.t_proyecto
     set nombre = p_nombre,
         direccion_pais = p_direccion_pais,
         direccion_departamento = p_direccion_departamento,
         direccion_municipio = p_direccion_municipio,
         direccion = p_direccion,
         codigo_postal = p_codigo_postal,
         telefono1 = p_telefono1,
         telefono2 = p_telefono2,
         mora_automatica = p_mora_automatica,
         fijar_parametros_mora = p_fijar_parametros_mora,
         forma_mora = p_forma_mora,
         interes_mora = p_interes_mora,
         fijo_mora = p_fijo_mora,
         mora_enganche = p_mora_enganche,
         dias_gracia = p_dias_gracia,
         dias_afectos = p_dias_afectos,
         inicio_calculo_mora = p_inicio_calculo_mora,
         calcular_mora_antes = p_calcular_mora_antes,
         minimo_mora = p_minimo_mora,
         minimo_abono_capital = p_minimo_abono_capital,
         inicio_abono_capital_estricto = p_inicio_abono_capital_estricto,
         promesa_vencida = p_promesa_vencida,
         promesa_correlativo = p_promesa_correlativo,
         visibilidad_ventas = p_visibilidad_ventas,
         visibilidad_cobros = p_visibilidad_cobros,
         logo_url = p_logo_url,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_proyecto', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_proyecto(character varying, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, smallint, numeric, numeric, smallint, integer, integer, date, smallint, numeric, numeric, date, smallint, smallint, smallint, smallint, character varying, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_proyecto(character varying, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, smallint, numeric, numeric, smallint, integer, integer, date, smallint, numeric, numeric, date, smallint, smallint, smallint, smallint, character varying, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Moneda del proyecto: activar o desactivar. La predeterminada no se apaga.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_proyecto_moneda(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_moneda character varying,
  p_activo smallint,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_proyecto_moneda%rowtype;
  v_row cartera.t_proyecto_moneda%rowtype;
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext(
    'fn_agregar_proyecto_moneda:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text
  ));

  select * into v_antes
    from cartera.t_proyecto_moneda
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and moneda = p_moneda
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Moneda no encontrada en el proyecto.');
  end if;

  if p_activo = 0 and v_antes.predeterminado = 1 then
    return jsonb_build_object('ok', false, 'error', 'No se puede desactivar la moneda predeterminada del proyecto.');
  end if;

  update cartera.t_proyecto_moneda
     set activo = p_activo
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and moneda = p_moneda
  returning * into v_row;

  if not found then
    raise exception 'Moneda no encontrada en el proyecto.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_proyecto_moneda', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'moneda', v_row.moneda),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_proyecto_moneda(character varying, integer, integer, character varying, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_proyecto_moneda(character varying, integer, integer, character varying, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Serie de factura. Si queda predeterminada, las demás del proyecto dejan de serlo.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_serie_factura(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_serie character varying,
  p_gface integer,
  p_id_docto_gface character varying,
  p_establecimiento smallint,
  p_dispositivo smallint,
  p_carpeta_dtes character varying,
  p_formato smallint,
  p_predeterminado smallint,
  p_activo smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_serie_factura%rowtype;
  v_row cartera.t_serie_factura%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  if coalesce(p_gface, 0) <> 0 then
    perform 1 from cartera.t_gface
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_gface;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'El certificador seleccionado no existe en este proyecto.');
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext(
    'fn_agregar_serie_factura:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text
  ));

  select * into v_antes
    from cartera.t_serie_factura
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and serie = p_serie
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta serie de facturas ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  update cartera.t_serie_factura
     set gface = p_gface,
         id_docto_gface = p_id_docto_gface,
         establecimiento = p_establecimiento,
         dispositivo = p_dispositivo,
         carpeta_dtes = p_carpeta_dtes,
         formato = p_formato,
         predeterminado = p_predeterminado,
         activo = p_activo,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and serie = p_serie
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  if p_predeterminado = 1 then
    update cartera.t_serie_factura
       set predeterminado = 0
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
       and serie <> p_serie;
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_serie_factura', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'serie', v_row.serie),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_serie_factura(character varying, integer, integer, character varying, integer, character varying, smallint, smallint, character varying, smallint, smallint, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_serie_factura(character varying, integer, integer, character varying, integer, character varying, smallint, smallint, character varying, smallint, smallint, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Serie de recibo. Si queda predeterminada, las demás del proyecto dejan de serlo.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_serie_recibo(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_serie character varying,
  p_serie_factura character varying,
  p_dias_fecha smallint,
  p_correlativo integer,
  p_formato smallint,
  p_predeterminado smallint,
  p_recibo_automatico smallint,
  p_activo smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_serie_recibo%rowtype;
  v_row cartera.t_serie_recibo%rowtype;
  v_correlativo integer;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext(
    'fn_agregar_serie_recibo:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text
  ));

  select * into v_antes
    from cartera.t_serie_recibo
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and serie = p_serie
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Esta serie de recibos ya fue eliminada por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  v_correlativo := case when p_recibo_automatico = 1 then 0 else coalesce(p_correlativo, 0) end;

  update cartera.t_serie_recibo
     set serie_factura = nullif(p_serie_factura, ''),
         dias_fecha = p_dias_fecha,
         correlativo = v_correlativo,
         formato = p_formato,
         predeterminado = p_predeterminado,
         recibo_automatico = p_recibo_automatico,
         activo = p_activo,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and serie = p_serie
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  if p_predeterminado = 1 then
    update cartera.t_serie_recibo
       set predeterminado = 0
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
       and serie <> p_serie;
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_serie_recibo', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'serie', v_row.serie),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_serie_recibo(character varying, integer, integer, character varying, character varying, smallint, integer, smallint, smallint, smallint, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_serie_recibo(character varying, integer, integer, character varying, character varying, smallint, integer, smallint, smallint, smallint, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Supervisor
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_supervisor(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_nombre character varying,
  p_activo smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_supervisor%rowtype;
  v_row cartera.t_supervisor%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_supervisor:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_supervisor
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este supervisor ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_supervisor
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre))
     and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un supervisor con ese nombre en este proyecto.');
  end if;

  update cartera.t_supervisor
     set nombre = p_nombre,
         activo = p_activo,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_supervisor', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_supervisor(character varying, integer, integer, integer, character varying, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_supervisor(character varying, integer, integer, integer, character varying, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Tipo de documento
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_tipo_documento(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_descripcion character varying,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_tipo_documento%rowtype;
  v_row cartera.t_tipo_documento%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_tipo_documento:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_tipo_documento
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este tipo de documento ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_tipo_documento
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and descripcion = btrim(p_descripcion) and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un tipo de documento con esa descripcion en este proyecto.');
  end if;

  update cartera.t_tipo_documento
     set descripcion = btrim(p_descripcion),
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_tipo_documento', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_tipo_documento(character varying, integer, integer, integer, character varying, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_tipo_documento(character varying, integer, integer, integer, character varying, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Tipo de ingreso. fijo no se modifica.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_tipo_ingreso(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_nombre character varying,
  p_etiqueta character varying,
  p_forma_pago smallint,
  p_moneda character varying,
  p_monto numeric,
  p_hasta_monto numeric,
  p_facturacion_item character varying,
  p_facturacion_descripcion character varying,
  p_mora smallint,
  p_impuesto smallint,
  p_editable smallint,
  p_activo smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_tipo_ingreso%rowtype;
  v_row cartera.t_tipo_ingreso%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_tipo_ingreso:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_tipo_ingreso
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este tipo de ingreso ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_tipo_ingreso
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and nombre = p_nombre and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un tipo ingreso con ese nombre en este proyecto.');
  end if;

  update cartera.t_tipo_ingreso
     set nombre = p_nombre,
         etiqueta = p_etiqueta,
         forma_pago = p_forma_pago,
         moneda = p_moneda,
         monto = p_monto,
         hasta_monto = p_hasta_monto,
         facturacion_item = p_facturacion_item,
         facturacion_descripcion = p_facturacion_descripcion,
         mora = p_mora,
         impuesto = p_impuesto,
         editable = p_editable,
         activo = p_activo,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_tipo_ingreso', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_tipo_ingreso(character varying, integer, integer, integer, character varying, character varying, smallint, character varying, numeric, numeric, character varying, character varying, smallint, smallint, smallint, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_tipo_ingreso(character varying, integer, integer, integer, character varying, character varying, smallint, character varying, numeric, numeric, character varying, character varying, smallint, smallint, smallint, smallint, timestamp with time zone, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Vendedor
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_actualizar_vendedor(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_codigo integer,
  p_nombre character varying,
  p_coordinador integer,
  p_activo smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_antes cartera.t_vendedor%rowtype;
  v_row cartera.t_vendedor%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  begin
    select au.email into v_usuario_email from auth.users au where au.id = p_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta and tu.userid = p_usuario;

  perform pg_advisory_xact_lock(hashtext('fn_agregar_vendedor:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text));

  select * into v_antes
    from cartera.t_vendedor
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Este vendedor ya fue eliminado por otro usuario. Cierra el formulario y recarga los datos.');
  end if;

  if v_antes.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error', 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  perform 1 from cartera.t_vendedor
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre))
     and codigo <> p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un vendedor con ese nombre en este proyecto.');
  end if;

  update cartera.t_vendedor
     set nombre = p_nombre,
         coordinador = coalesce(p_coordinador, 0),
         activo = p_activo,
         modifico_usuario = p_usuario,
         modifico_fecha = v_ahora
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and codigo = p_codigo
     and modifico_fecha = p_modifico_fecha
  returning * into v_row;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_vendedor', 'UPDATE', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    to_jsonb(v_antes), to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_actualizar_vendedor(character varying, integer, integer, integer, character varying, integer, smallint, timestamp with time zone, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_actualizar_vendedor(character varying, integer, integer, integer, character varying, integer, smallint, timestamp with time zone, uuid) TO service_role;
