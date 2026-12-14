-- Pago de cuotas.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Reemplaza la envoltura anterior. fn_registrar_pago_cuotas_base, si existe,
-- queda sin uso.
--
-- Graba el recibo y, si la forma es depósito o transferencia, la transacción
-- bancaria. El plan lo rearma fn_armar_estado_cuenta en la misma transacción.
-- El número automático lo asigna el trigger de t_recibo_caja, el mismo de la reserva.
-- El historial del recibo queda en esta función. Si algo falla, no queda nada.

DO $drop$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'cartera'
      AND p.proname = 'fn_registrar_pago_cuotas'
  LOOP
    EXECUTE 'DROP FUNCTION ' || r.sig;
  END LOOP;
END
$drop$;

CREATE FUNCTION cartera.fn_registrar_pago_cuotas(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_serie character varying,
  p_numero bigint,
  p_fecha date,
  p_cobrador integer,
  p_forma_pago smallint,
  p_banco integer,
  p_numero_cuenta character varying,
  p_numero_documento character varying,
  p_cuenta_bancaria integer,
  p_moneda character varying,
  p_tasa_cambio numeric,
  p_monto numeric,
  p_cliente_nombre character varying,
  p_usuario uuid,
  p_cuotas jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_estado smallint;
  v_cliente bigint;
  v_fase integer;
  v_manzana character varying;
  v_lote character varying;
  v_abiertas integer;
  v_item jsonb;
  v_tipo smallint;
  v_cuota integer;
  v_stamp timestamptz;
  v_row_stamp timestamptz;
  v_automatico smallint;
  v_numero bigint;
  v_tipo_transaccion smallint;
  v_transaccion character varying;
  v_plan jsonb;
  v_pagada boolean;
  v_despues jsonb;
  v_usuario_email text;
  v_usuario_nombre text;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' then
    raise exception 'Sesión no válida.';
  end if;
  if coalesce(p_empresa, 0) = 0 or coalesce(p_proyecto, 0) = 0 or coalesce(p_promesa, 0) = 0 then
    raise exception 'Selecciona una promesa valida.';
  end if;
  if p_serie is null or btrim(p_serie) = '' then
    raise exception 'Selecciona la serie de recibo.';
  end if;
  if p_fecha is null then
    raise exception 'La fecha es requerida.';
  end if;
  if coalesce(p_cobrador, 0) = 0 then
    raise exception 'Selecciona el cobrador.';
  end if;
  if coalesce(p_forma_pago, 0) = 0 then
    raise exception 'Selecciona la forma de pago.';
  end if;
  if p_moneda is null or btrim(p_moneda) = '' then
    raise exception 'Selecciona la moneda.';
  end if;
  if coalesce(p_tasa_cambio, 0) <= 0 then
    raise exception 'La tasa de cambio debe ser mayor a cero.';
  end if;
  if coalesce(p_monto, 0) <= 0 then
    raise exception 'El monto a pagar debe ser mayor a cero.';
  end if;
  if coalesce(jsonb_array_length(p_cuotas), 0) = 0 then
    raise exception 'No hay cuotas pendientes para esta promesa.';
  end if;
  if p_forma_pago = 2 and (coalesce(p_banco, 0) = 0 or nullif(btrim(p_numero_documento), '') is null) then
    raise exception 'Completa los datos del cheque.';
  end if;
  if p_forma_pago in (3, 4) and (coalesce(p_cuenta_bancaria, 0) = 0 or nullif(btrim(p_numero_documento), '') is null) then
    raise exception 'Completa los datos de la cuenta bancaria.';
  end if;

  select estado, cliente, fase, manzana, lote
    into v_estado, v_cliente, v_fase, v_manzana, v_lote
  from cartera.t_promesa
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa
  for update;

  if not found then
    raise exception 'Promesa no encontrada.';
  end if;
  if v_estado <> 1 then
    raise exception 'Solo se puede registrar un pago de una promesa vigente.';
  end if;

  perform 1
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
  for update;

  select count(*)
    into v_abiertas
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and estado <> 2;

  if v_abiertas <> jsonb_array_length(p_cuotas) then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  for v_item in
    select value
    from jsonb_array_elements(p_cuotas)
  loop
    v_tipo := (v_item->>'tipo_cuota')::smallint;
    v_cuota := (v_item->>'cuota')::integer;
    v_stamp := nullif(v_item->>'modifico_fecha', '')::timestamptz;

    select modifico_fecha
      into v_row_stamp
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and tipo_cuota = v_tipo
      and cuota = v_cuota
      and estado <> 2;

    if not found or v_row_stamp is distinct from v_stamp then
      raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
    end if;
  end loop;

  select recibo_automatico
    into v_automatico
  from cartera.t_serie_recibo
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and serie = p_serie
  for update;

  if not found then
    raise exception 'Serie de recibo no encontrada.';
  end if;

  if coalesce(v_automatico, 0) = 1 then
    insert into cartera.t_recibo_caja (
      cuenta, empresa, proyecto, serie, fecha, cliente, fase, manzana, lote,
      forma_pago, banco, numero_cuenta, numero_documento, cuenta_deposito, cobrador,
      moneda, tasa_cambio, monto, mora, abono_capital, tipo_ingreso, promesa, reserva, estado,
      agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_serie, p_fecha, v_cliente, v_fase, v_manzana, v_lote,
      p_forma_pago, coalesce(p_banco, 0), p_numero_cuenta, p_numero_documento, coalesce(p_cuenta_bancaria, 0), p_cobrador,
      p_moneda, p_tasa_cambio, p_monto, 0, 0, 0, p_promesa, 0, 1,
      p_usuario, now(), p_usuario, now()
    )
    returning numero into v_numero;
  else
    if coalesce(p_numero, 0) <= 0 then
      raise exception 'Ingresa el numero de recibo.';
    end if;
    if exists (
      select 1
      from cartera.t_recibo_caja
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and serie = p_serie
        and numero = p_numero
    ) then
      raise exception 'Ya existe un recibo con ese numero en esta serie.';
    end if;

    insert into cartera.t_recibo_caja (
      cuenta, empresa, proyecto, serie, numero, fecha, cliente, fase, manzana, lote,
      forma_pago, banco, numero_cuenta, numero_documento, cuenta_deposito, cobrador,
      moneda, tasa_cambio, monto, mora, abono_capital, tipo_ingreso, promesa, reserva, estado,
      agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_serie, p_numero, p_fecha, v_cliente, v_fase, v_manzana, v_lote,
      p_forma_pago, coalesce(p_banco, 0), p_numero_cuenta, p_numero_documento, coalesce(p_cuenta_bancaria, 0), p_cobrador,
      p_moneda, p_tasa_cambio, p_monto, 0, 0, 0, p_promesa, 0, 1,
      p_usuario, now(), p_usuario, now()
    )
    returning numero into v_numero;
  end if;

  if p_forma_pago in (3, 4) then
    if p_forma_pago = 3 then
      v_tipo_transaccion := 2;
    else
      v_tipo_transaccion := 5;
    end if;

    insert into cartera.t_transaccion_bancaria (
      cuenta, empresa, proyecto, cuenta_bancaria, tipo_transaccion, fecha, numero_documento, valor,
      tipo_saldo, a_nombre_de, comentario, estado, usuario_agrego, fecha_agrego, usuario_modifico, fecha_modifico
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_cuenta_bancaria, v_tipo_transaccion, p_fecha, p_numero_documento, p_monto,
      2, p_cliente_nombre,
      'PAGO CUOTAS PROMESA ' || p_promesa,
      1, p_usuario, now(), p_usuario, now()
    )
    returning numero_transaccion into v_transaccion;

    update cartera.t_recibo_caja
    set transaccion_bancaria = v_transaccion
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and serie = p_serie
      and numero = v_numero;
  end if;

  v_plan := cartera.fn_armar_estado_cuenta(
    p_cuenta, p_empresa, p_proyecto, p_promesa, p_fecha
  );
  v_pagada := coalesce((v_plan->>'promesa_pagada')::boolean, false);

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

  return jsonb_build_object(
    'numero_recibo', v_numero,
    'promesa_pagada', v_pagada
  );
exception when others then
  return jsonb_build_object('error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_registrar_pago_cuotas(
  character varying, integer, integer, bigint, character varying, bigint, date,
  integer, smallint, integer, character varying, character varying, integer,
  character varying, numeric, numeric, character varying, uuid, jsonb
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_registrar_pago_cuotas(
  character varying, integer, integer, bigint, character varying, bigint, date,
  integer, smallint, integer, character varying, character varying, integer,
  character varying, numeric, numeric, character varying, uuid, jsonb
) TO service_role;

DO $roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION cartera.fn_registrar_pago_cuotas(character varying, integer, integer, bigint, character varying, bigint, date, integer, smallint, integer, character varying, character varying, integer, character varying, numeric, numeric, character varying, uuid, jsonb) FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION cartera.fn_registrar_pago_cuotas(character varying, integer, integer, bigint, character varying, bigint, date, integer, smallint, integer, character varying, character varying, integer, character varying, numeric, numeric, character varying, uuid, jsonb) FROM authenticated';
  END IF;
END
$roles$;
