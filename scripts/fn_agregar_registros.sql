-- Altas de catálogo.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Cada función es todo o nada: si un paso falla, no se graba el registro ni el historial.
-- La pantalla llama a cartera.fn_agregar_<entidad> con service_role.
-- El alta ya no hace INSERT desde la aplicación. El historial (operacion INSERT) queda aquí.
--
-- El código automático se calcula dentro del candado de la transacción.
-- Si un trigger BEFORE INSERT reemplaza el código, el historial usa el de RETURNING.

-- ---------------------------------------------------------------------------
-- Banco
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_banco(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_nombre character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_banco%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_banco
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and nombre = p_nombre;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un banco con ese nombre en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_banco
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_banco (
    cuenta, empresa, proyecto, codigo, nombre,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_nombre,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_banco', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_banco(character varying, integer, integer, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_banco(character varying, integer, integer, character varying, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Cliente
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_cliente(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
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
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_cliente%rowtype;
  v_codigo bigint;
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

  perform 1 from cartera.t_cliente
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre));
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un cliente con ese nombre en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_cliente
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_cliente (
    cuenta, empresa, proyecto, codigo, nombre, direccion,
    direccion_pais, direccion_departamento, direccion_municipio, codigo_postal,
    telefono1, telefono2, correo, nombre_factura, identificacion_tributaria,
    tipo_identificacion, regimen_iva,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_nombre, p_direccion,
    p_direccion_pais, p_direccion_departamento, p_direccion_municipio, p_codigo_postal,
    p_telefono1, p_telefono2, p_correo, p_nombre_factura, p_identificacion_tributaria,
    p_tipo_identificacion, p_regimen_iva,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_cliente', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_cliente(character varying, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_cliente(character varying, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Cobrador
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_cobrador(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_nombre character varying,
  p_activo smallint,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_cobrador%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_cobrador
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre));
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un cobrador con ese nombre en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_cobrador
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_cobrador (
    cuenta, empresa, proyecto, codigo, nombre, activo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_nombre, p_activo,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_cobrador', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_cobrador(character varying, integer, integer, character varying, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_cobrador(character varying, integer, integer, character varying, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Coordinador
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_coordinador(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_supervisor integer,
  p_nombre character varying,
  p_activo smallint,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_coordinador%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_coordinador
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre));
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un coordinador con ese nombre en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_coordinador
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_coordinador (
    cuenta, empresa, proyecto, codigo, nombre, supervisor, activo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_nombre, coalesce(p_supervisor, 0), p_activo,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_coordinador', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_coordinador(character varying, integer, integer, integer, character varying, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_coordinador(character varying, integer, integer, integer, character varying, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Cuenta bancaria
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_cuenta_bancaria(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_banco integer,
  p_numero character varying,
  p_nombre character varying,
  p_moneda character varying,
  p_activo smallint,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_cuenta_bancaria%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_cuenta_bancaria
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and banco = p_banco and numero = p_numero;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una cuenta bancaria con ese banco y número en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_cuenta_bancaria
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_cuenta_bancaria (
    cuenta, empresa, proyecto, codigo, numero, nombre, banco, moneda, activo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_numero, p_nombre, p_banco, p_moneda, p_activo,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_cuenta_bancaria', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_cuenta_bancaria(character varying, integer, integer, integer, character varying, character varying, character varying, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_cuenta_bancaria(character varying, integer, integer, integer, character varying, character varying, character varying, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Empresa
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_empresa(
  p_cuenta character varying,
  p_nombre character varying,
  p_razon_social character varying,
  p_identificacion_tributaria character varying,
  p_direccion_pais character varying,
  p_direccion_departamento character varying,
  p_direccion_municipio character varying,
  p_direccion character varying,
  p_codigo_postal character varying,
  p_regimen_isr smallint,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_empresa%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_empresa
   where cuenta = p_cuenta and nombre = p_nombre;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una empresa con ese nombre.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_empresa
   where cuenta = p_cuenta;

  insert into cartera.t_empresa (
    cuenta, codigo, nombre, razon_social, identificacion_tributaria,
    direccion_pais, direccion_departamento, direccion_municipio, direccion, codigo_postal,
    regimen_isr, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, v_codigo, p_nombre, p_razon_social, p_identificacion_tributaria,
    p_direccion_pais, p_direccion_departamento, p_direccion_municipio, p_direccion, p_codigo_postal,
    p_regimen_isr, p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_empresa', 'INSERT', p_cuenta,
    jsonb_build_object('codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_empresa(character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_empresa(character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Fase
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_fase(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_nombre character varying,
  p_medida character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_fase%rowtype;
  v_codigo integer;
  v_total integer;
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

  select count(*) into v_total
    from cartera.t_fase
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;
  if v_total >= 2 then
    return jsonb_build_object('ok', false, 'error', 'Este proyecto ya tiene 2 fases. Para agregar más fases, cree un nuevo proyecto.');
  end if;

  perform 1 from cartera.t_fase
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and nombre = btrim(p_nombre);
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una fase con ese nombre en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_fase
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_fase (
    cuenta, empresa, proyecto, codigo, nombre, medida,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_nombre, p_medida,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_fase', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_fase(character varying, integer, integer, character varying, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_fase(character varying, integer, integer, character varying, character varying, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- GFACE. El historial no guarda token ni contraseña del certificado.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_gface(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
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
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_gface%rowtype;
  v_codigo integer;
  v_despues jsonb;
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

  perform 1 from cartera.t_gface
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(nombre) = upper(p_nombre);
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un certificador con ese nombre en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_gface
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_gface (
    cuenta, empresa, proyecto, codigo, nombre, requestor, entity, user_name, token,
    web_service, web_service_documento, certificado_post, certificado_ruta, certificado_nombre,
    certificado_contrasena, correo_envio, correo_copia, primera_firma, validar_identificacion,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_nombre, p_requestor, p_entity, p_user_name, p_token,
    p_web_service, p_web_service_documento, p_certificado_post, p_certificado_ruta, p_certificado_nombre,
    p_certificado_contrasena, p_correo_envio, p_correo_copia, p_primera_firma, p_validar_identificacion,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  v_despues := to_jsonb(v_row) - 'token' - 'certificado_contrasena';

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_gface', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, v_despues,
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_gface(character varying, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_gface(character varying, integer, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Lote. agrego_fecha y modifico_fecha son timestamp sin zona horaria.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_lote(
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
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_lote%rowtype;
  v_ahora timestamp := clock_timestamp() AT TIME ZONE 'utc';
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;
  if p_empresa is null or p_empresa = 0 then
    return jsonb_build_object('ok', false, 'error', 'Selecciona la empresa.');
  end if;
  if p_proyecto is null or p_proyecto = 0 then
    return jsonb_build_object('ok', false, 'error', 'Selecciona el proyecto.');
  end if;
  if p_fase is null or p_fase = 0 then
    return jsonb_build_object('ok', false, 'error', 'Selecciona la fase.');
  end if;
  if p_manzana is null or btrim(p_manzana) = '' then
    return jsonb_build_object('ok', false, 'error', 'Selecciona la manzana.');
  end if;
  if p_codigo is null or btrim(p_codigo) = '' then
    return jsonb_build_object('ok', false, 'error', 'El codigo es requerido.');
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

  perform 1 from cartera.t_lote
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and fase = p_fase and manzana = p_manzana and codigo = p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un lote con ese codigo.');
  end if;

  insert into cartera.t_lote (
    cuenta, empresa, proyecto, fase, manzana, codigo, moneda, valor, extension,
    finca, folio, libro, norte, sur, este, oeste, otro, promesa, recibo_numero,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, p_fase, p_manzana, p_codigo, p_moneda, p_valor, p_extension,
    p_finca, p_folio, p_libro, p_norte, p_sur, p_este, p_oeste, p_otro, 0, 0,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_lote', 'INSERT', p_cuenta,
    jsonb_build_object(
      'empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'fase', v_row.fase,
      'manzana', v_row.manzana, 'codigo', v_row.codigo
    ),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un lote con ese codigo.');
  when others then
    return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_lote(character varying, integer, integer, integer, character varying, character varying, character varying, numeric, numeric, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_lote(character varying, integer, integer, integer, character varying, character varying, character varying, numeric, numeric, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Manzana
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_manzana(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_fase integer,
  p_codigo character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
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

  perform 1 from cartera.t_manzana
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and fase = p_fase and codigo = p_codigo;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una manzana con ese codigo en esta fase.');
  end if;

  insert into cartera.t_manzana (
    cuenta, empresa, proyecto, fase, codigo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, p_fase, p_codigo,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_manzana', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'fase', v_row.fase, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_manzana(character varying, integer, integer, integer, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_manzana(character varying, integer, integer, integer, character varying, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Proyecto. También graba la moneda predeterminada y la tasa inicial 1.00.
-- El historial es solo del encabezado, igual que el alta anterior.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_proyecto(
  p_cuenta character varying,
  p_empresa integer,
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
  p_moneda character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_proyecto%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_proyecto
   where cuenta = p_cuenta and empresa = p_empresa and nombre = p_nombre;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un proyecto con ese nombre en esta empresa.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_proyecto
   where cuenta = p_cuenta and empresa = p_empresa;

  insert into cartera.t_proyecto (
    cuenta, empresa, codigo, nombre,
    direccion_pais, direccion_departamento, direccion_municipio, direccion, codigo_postal,
    telefono1, telefono2,
    mora_automatica, fijar_parametros_mora, forma_mora, interes_mora, fijo_mora, mora_enganche,
    dias_gracia, dias_afectos, inicio_calculo_mora, calcular_mora_antes,
    minimo_mora, minimo_abono_capital, inicio_abono_capital_estricto,
    promesa_vencida, promesa_correlativo, visibilidad_ventas, visibilidad_cobros, logo_url,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, v_codigo, p_nombre,
    p_direccion_pais, p_direccion_departamento, p_direccion_municipio, p_direccion, p_codigo_postal,
    p_telefono1, p_telefono2,
    p_mora_automatica, p_fijar_parametros_mora, p_forma_mora, p_interes_mora, p_fijo_mora, p_mora_enganche,
    p_dias_gracia, p_dias_afectos, p_inicio_calculo_mora, p_calcular_mora_antes,
    p_minimo_mora, p_minimo_abono_capital, p_inicio_abono_capital_estricto,
    p_promesa_vencida, p_promesa_correlativo, p_visibilidad_ventas, p_visibilidad_cobros, p_logo_url,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_proyecto_moneda (
    cuenta, empresa, proyecto, moneda, predeterminado, activo, agrego_usuario, agrego_fecha
  ) values (
    p_cuenta, p_empresa, v_row.codigo, p_moneda, 1, 1, p_usuario, v_ahora
  );

  insert into cartera.t_moneda_tasa_cambio (
    cuenta, empresa, proyecto, moneda, fecha, tasa_cambio, agrego_usuario, agrego_fecha
  ) values (
    p_cuenta, p_empresa, v_row.codigo, p_moneda, (timezone('utc', v_ahora))::date, 1.00, p_usuario, v_ahora
  );

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_proyecto', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'codigo', v_row.codigo);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_proyecto(character varying, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, smallint, numeric, numeric, smallint, integer, integer, date, smallint, numeric, numeric, date, smallint, smallint, smallint, smallint, character varying, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_proyecto(character varying, integer, character varying, character varying, character varying, character varying, character varying, character varying, character varying, character varying, smallint, smallint, smallint, numeric, numeric, smallint, integer, integer, date, smallint, numeric, numeric, date, smallint, smallint, smallint, smallint, character varying, character varying, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Moneda de un proyecto ya existente
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_proyecto_moneda(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_moneda character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_proyecto_moneda%rowtype;
  v_total integer;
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
    'fn_agregar_proyecto_moneda:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text
  ));

  perform 1 from cartera.t_proyecto_moneda
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and moneda = p_moneda;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Esta moneda ya está registrada en el proyecto.');
  end if;

  select count(*) into v_total
    from cartera.t_proyecto_moneda
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_proyecto_moneda (
    cuenta, empresa, proyecto, moneda, predeterminado, activo, agrego_usuario, agrego_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, p_moneda, case when v_total = 0 then 1 else 0 end, 1, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_proyecto_moneda', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'moneda', v_row.moneda),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_proyecto_moneda(character varying, integer, integer, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_proyecto_moneda(character varying, integer, integer, character varying, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Serie de factura. Si queda predeterminada, las demás del proyecto dejan de serlo.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_serie_factura(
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
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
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

  perform 1 from cartera.t_serie_factura
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and serie = p_serie;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una serie con ese código en este proyecto.');
  end if;

  insert into cartera.t_serie_factura (
    cuenta, empresa, proyecto, serie, gface, id_docto_gface, establecimiento, dispositivo,
    carpeta_dtes, formato, predeterminado, activo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, p_serie, p_gface, p_id_docto_gface, p_establecimiento, p_dispositivo,
    p_carpeta_dtes, p_formato, p_predeterminado, p_activo,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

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
    't_serie_factura', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'serie', v_row.serie),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_serie_factura(character varying, integer, integer, character varying, integer, character varying, smallint, smallint, character varying, smallint, smallint, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_serie_factura(character varying, integer, integer, character varying, integer, character varying, smallint, smallint, character varying, smallint, smallint, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Serie de recibo. Si queda predeterminada, las demás del proyecto dejan de serlo.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_serie_recibo(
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
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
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

  perform 1 from cartera.t_serie_recibo
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and serie = p_serie;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una serie con ese código en este proyecto.');
  end if;

  if p_predeterminado = 1 then
    update cartera.t_serie_recibo
       set predeterminado = 0
     where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
       and serie <> p_serie;
  end if;

  v_correlativo := case when p_recibo_automatico = 1 then 0 else coalesce(p_correlativo, 0) end;

  insert into cartera.t_serie_recibo (
    cuenta, empresa, proyecto, serie, serie_factura, dias_fecha, correlativo, formato,
    predeterminado, recibo_automatico, activo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, p_serie, nullif(p_serie_factura, ''), p_dias_fecha, v_correlativo, p_formato,
    p_predeterminado, p_recibo_automatico, p_activo,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_serie_recibo', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'serie', v_row.serie),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_serie_recibo(character varying, integer, integer, character varying, character varying, smallint, integer, smallint, smallint, smallint, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_serie_recibo(character varying, integer, integer, character varying, character varying, smallint, integer, smallint, smallint, smallint, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Supervisor
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_supervisor(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_nombre character varying,
  p_activo smallint,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_supervisor%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_supervisor
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre));
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un supervisor con ese nombre en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_supervisor
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_supervisor (
    cuenta, empresa, proyecto, codigo, nombre, activo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_nombre, p_activo,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_supervisor', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_supervisor(character varying, integer, integer, character varying, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_supervisor(character varying, integer, integer, character varying, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Tasa de cambio. La fecha tiene que ser posterior a las ya registradas.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_tasa_cambio(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_moneda character varying,
  p_fecha date,
  p_tasa_cambio numeric,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_moneda_tasa_cambio%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;
  if p_tasa_cambio is null or p_tasa_cambio <= 0 then
    return jsonb_build_object('ok', false, 'error', 'La tasa de cambio debe ser mayor a cero.');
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
    'fn_agregar_tasa_cambio:' || p_cuenta || ':' || p_empresa::text || ':' || p_proyecto::text || ':' || p_moneda
  ));

  perform 1 from cartera.t_moneda_tasa_cambio
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and moneda = p_moneda and fecha >= p_fecha;
  if found then
    return jsonb_build_object('ok', false, 'error', 'La fecha debe ser posterior a la última tasa registrada para esta moneda.');
  end if;

  insert into cartera.t_moneda_tasa_cambio (
    cuenta, empresa, proyecto, moneda, fecha, tasa_cambio, agrego_usuario, agrego_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, p_moneda, p_fecha, p_tasa_cambio, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_moneda_tasa_cambio', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'moneda', v_row.moneda, 'fecha', v_row.fecha),
    null,
    jsonb_build_object(
      'empresa', v_row.empresa,
      'proyecto', v_row.proyecto,
      'moneda', v_row.moneda,
      'fecha', v_row.fecha,
      'tasa_cambio', v_row.tasa_cambio
    ),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_tasa_cambio(character varying, integer, integer, character varying, date, numeric, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_tasa_cambio(character varying, integer, integer, character varying, date, numeric, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Tipo de documento
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_tipo_documento(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_descripcion character varying,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_tipo_documento%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_tipo_documento
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and descripcion = btrim(p_descripcion);
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un tipo de documento con esa descripcion en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_tipo_documento
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_tipo_documento (
    cuenta, empresa, proyecto, codigo, descripcion,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_descripcion,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_tipo_documento', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_tipo_documento(character varying, integer, integer, character varying, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_tipo_documento(character varying, integer, integer, character varying, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Tipo de ingreso
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_tipo_ingreso(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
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
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_tipo_ingreso%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_tipo_ingreso
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and nombre = p_nombre;
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un tipo ingreso con ese nombre en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_tipo_ingreso
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_tipo_ingreso (
    cuenta, empresa, proyecto, codigo, nombre, etiqueta, forma_pago, moneda, monto, hasta_monto,
    facturacion_item, facturacion_descripcion, mora, impuesto, editable, fijo, activo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_nombre, p_etiqueta, p_forma_pago, p_moneda, p_monto, p_hasta_monto,
    p_facturacion_item, p_facturacion_descripcion, p_mora, p_impuesto, p_editable, 0, p_activo,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_tipo_ingreso', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_tipo_ingreso(character varying, integer, integer, character varying, character varying, smallint, character varying, numeric, numeric, character varying, character varying, smallint, smallint, smallint, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_tipo_ingreso(character varying, integer, integer, character varying, character varying, smallint, character varying, numeric, numeric, character varying, character varying, smallint, smallint, smallint, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Vendedor
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_vendedor(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_nombre character varying,
  p_coordinador integer,
  p_activo smallint,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_vendedor%rowtype;
  v_codigo integer;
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

  perform 1 from cartera.t_vendedor
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
     and upper(btrim(nombre)) = upper(btrim(p_nombre));
  if found then
    return jsonb_build_object('ok', false, 'error', 'Ya existe un vendedor con ese nombre en este proyecto.');
  end if;

  select coalesce(max(codigo), 0) + 1 into v_codigo
    from cartera.t_vendedor
   where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto;

  insert into cartera.t_vendedor (
    cuenta, empresa, proyecto, codigo, nombre, coordinador, activo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_codigo, p_nombre, coalesce(p_coordinador, 0), p_activo,
    p_usuario, v_ahora, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_vendedor', 'INSERT', p_cuenta,
    jsonb_build_object('empresa', v_row.empresa, 'proyecto', v_row.proyecto, 'codigo', v_row.codigo),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_vendedor(character varying, integer, integer, character varying, integer, smallint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_vendedor(character varying, integer, integer, character varying, integer, smallint, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Documento de promesa. La secuencia la asigna la tabla. El archivo ya está en storage.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION cartera.fn_agregar_promesa_documento(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_tipo_documento integer,
  p_archivo_path character varying,
  p_nombre_archivo character varying,
  p_tamano bigint,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row cartera.t_promesa_documentos%rowtype;
  v_ahora timestamptz := clock_timestamp();
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' or p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;
  if p_tipo_documento is null or p_tipo_documento = 0 then
    return jsonb_build_object('ok', false, 'error', 'Selecciona el tipo de documento.');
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

  insert into cartera.t_promesa_documentos (
    cuenta, empresa, proyecto, promesa, tipo_documento,
    archivo_path, nombre_archivo, tamano, agrego_usuario, agrego_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, p_promesa, p_tipo_documento,
    p_archivo_path, p_nombre_archivo, p_tamano, p_usuario, v_ahora
  )
  returning * into v_row;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_promesa_documentos', 'INSERT', p_cuenta,
    jsonb_build_object(
      'empresa', v_row.empresa, 'proyecto', v_row.proyecto,
      'promesa', v_row.promesa, 'secuencia', v_row.secuencia
    ),
    null, to_jsonb(v_row),
    p_usuario, v_usuario_email, v_usuario_nombre
  );

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_agregar_promesa_documento(character varying, integer, integer, bigint, integer, character varying, character varying, bigint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_agregar_promesa_documento(character varying, integer, integer, bigint, integer, character varying, character varying, bigint, uuid) TO service_role;
