-- Crea una promesa y deja el historial del encabezado en la misma transacción.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Si cualquier paso falla, no se graba nada.
-- La pantalla llama a cartera.fn_crear_promesa.
--
--   1. Bloquea el lote y comprueba disponibilidad
--   2. INSERT t_promesa
--   3. UPDATE t_lote
--   4. Si hay reserva activa del mismo cliente: la reserva pasa a Promesa y su recibo queda vinculado
--   5. INSERT t_promesa_parametros
--   6. INSERT t_promesa_otros
--   7. Genera el plan de pagos
--   8. Genera el plan de otros ingresos
--   9. Si hubo reserva, aplica su recibo como primer pago del plan
--  10. INSERT t_audit_log solo del encabezado (t_promesa). El plan, los parámetros,
--      los otros ingresos y el pago de la reserva no entran en esta fila.

CREATE OR REPLACE FUNCTION cartera.fn_crear_promesa(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_numero bigint,
  p_referencia character varying,
  p_fecha date,
  p_cliente bigint,
  p_vendedor integer,
  p_fase integer,
  p_manzana character varying,
  p_lote character varying,
  p_moneda character varying,
  p_valor_lote numeric,
  p_subsidio numeric,
  p_arras numeric,
  p_monto_enganche numeric,
  p_primer_enganche numeric,
  p_plazo_enganche integer,
  p_interes_anual numeric,
  p_forma_mora smallint,
  p_interes_mora numeric,
  p_fijo_mora smallint,
  p_mora_enganche smallint,
  p_dias_gracia integer,
  p_dias_afectos smallint,
  p_forma_financiamiento smallint,
  p_fecha_financiamiento date,
  p_monto_financiamiento numeric,
  p_plazo_financiamiento integer,
  p_venta smallint,
  p_observacion character varying,
  p_estado smallint,
  p_agrego_usuario uuid,
  p_lote_modifico_fecha timestamp without time zone,
  p_otros jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_lote_row          cartera.t_lote%rowtype;
  v_dup_count         integer;
  v_promesa_row       cartera.t_promesa%rowtype;
  v_reserva_numero    bigint;
  v_reserva_cliente   bigint;
  v_plan_pago_result  jsonb;
  v_plan_otros_result jsonb;
  v_recibo_serie      character varying;
  v_recibo_numero     bigint;
  v_recibo_monto      numeric;
  v_recibo_tasa       numeric;
  v_monto_aplicar     numeric;
  v_aplicar_result    jsonb;
  v_usuario_email     text;
  v_usuario_nombre    text;
begin

  begin
    select au.email
      into v_usuario_email
      from auth.users au
     where au.id = p_agrego_usuario;
  exception when others then
    v_usuario_email := null;
  end;

  select nullif(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    into v_usuario_nombre
    from cartera.t_usuario tu
   where tu.cuenta = p_cuenta
     and tu.userid = p_agrego_usuario;

  -- 1. Bloquear fila del lote y verificar disponibilidad
  select * into v_lote_row
  from cartera.t_lote
  where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
    and fase = p_fase and manzana = p_manzana and codigo = p_lote
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Lote no encontrado.');
  end if;

  if v_lote_row.promesa <> 0 then
    return jsonb_build_object('ok', false, 'error',
      'Este lote ya tiene una promesa asociada. Recarga los datos e intenta de nuevo.');
  end if;

  if v_lote_row.modifico_fecha <> p_lote_modifico_fecha then
    return jsonb_build_object('ok', false, 'error',
      'El lote fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  -- 1b. Si el lote tiene una reserva activa, la promesa solo puede crearse con el mismo cliente
  if v_lote_row.recibo_numero <> 0 then
    select numero, cliente into v_reserva_numero, v_reserva_cliente
    from cartera.t_reserva
    where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
      and fase = p_fase and manzana = p_manzana and lote = p_lote
      and estado = 1
    order by numero desc
    limit 1;

    if v_reserva_cliente is not null and v_reserva_cliente <> p_cliente then
      return jsonb_build_object('ok', false, 'error',
        'Este lote tiene una reserva activa a nombre de otro cliente. La promesa debe crearse con el mismo cliente de la reserva.');
    end if;
  end if;

  -- 2. Validar duplicado de numero (solo aplica cuando el usuario lo ingresa manualmente)
  if p_numero <> 0 then
    select count(*) into v_dup_count
    from cartera.t_promesa
    where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and numero = p_numero;

    if v_dup_count > 0 then
      return jsonb_build_object('ok', false, 'error', 'Ya existe una promesa con ese numero en este proyecto.');
    end if;
  end if;

  -- Paso 1: INSERT t_promesa (el trigger fn_correlativo_promesa asigna numero si aplica)
  insert into cartera.t_promesa (
    cuenta, empresa, proyecto, numero, referencia, fecha, cliente, vendedor, fase, manzana, lote,
    moneda, valor_lote, subsidio, arras, monto_enganche, primer_enganche, plazo_enganche, interes_anual,
    forma_mora, interes_mora, fijo_mora, mora_enganche, dias_gracia, dias_afectos,
    forma_financiamiento, fecha_financiamiento, monto_financiamiento, plazo_financiamiento,
    venta, observacion, estado,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, p_numero, p_referencia, p_fecha, p_cliente, p_vendedor, p_fase, p_manzana, p_lote,
    p_moneda, p_valor_lote, p_subsidio, p_arras, p_monto_enganche, p_primer_enganche, p_plazo_enganche, p_interes_anual,
    p_forma_mora, p_interes_mora, p_fijo_mora, p_mora_enganche, p_dias_gracia, p_dias_afectos,
    p_forma_financiamiento, p_fecha_financiamiento, p_monto_financiamiento, p_plazo_financiamiento,
    p_venta, p_observacion, p_estado,
    p_agrego_usuario, now(), p_agrego_usuario, now()
  )
  returning * into v_promesa_row;

  -- Paso 2: UPDATE t_lote -- marcar el lote con la promesa recien creada
  update cartera.t_lote
  set promesa = v_promesa_row.numero, modifico_usuario = p_agrego_usuario, modifico_fecha = now()
  where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
    and fase = p_fase and manzana = p_manzana and codigo = p_lote;

  -- Pasos 3 y 4: si la promesa nace de una reserva activa, la reserva pasa a
  -- estado 2 (Promesa) y su recibo de caja se vincula como primer pago de la promesa.
  if v_lote_row.recibo_numero <> 0 and v_reserva_numero is not null then

    -- Paso 3: UPDATE t_reserva
    update cartera.t_reserva
    set estado = 2,
        modifico_usuario = p_agrego_usuario,
        modifico_fecha = now()
    where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
      and numero = v_reserva_numero;

    -- Paso 4: UPDATE t_recibo_caja -- vincula el recibo de la reserva con la promesa
    -- recien creada y captura sus datos (serie/numero/monto/tasa) para aplicarlo
    -- como pago de cuotas en el Paso 9.
    update cartera.t_recibo_caja
    set promesa = v_promesa_row.numero
    where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto
      and reserva = v_reserva_numero
    returning serie, numero, monto, tasa_cambio
      into v_recibo_serie, v_recibo_numero, v_recibo_monto, v_recibo_tasa;

  end if;

  -- Paso 5: INSERT t_promesa_parametros -- version inicial de las condiciones de
  -- financiamiento y mora con las que nace la promesa.
  -- apartir_de es timestamptz. Se guarda la medianoche UTC del día de la promesa
  -- para que el prefijo de la fecha no cambie con la zona de la sesión.
  insert into cartera.t_promesa_parametros (
    cuenta, empresa, proyecto, promesa, apartir_de,
    enganche_condiciones, enganche_monto, enganche_primer, enganche_plazo, enganche_mora,
    financiamiento_condiciones, financiamiento_forma, financiamiento_monto, financiamiento_plazo,
    financiamiento_fecha_primera_cuota, financiamiento_tasa_interes,
    mora_condiciones, mora_forma, mora_tasa_interes, mora_fijo, mora_dias_afectos, mora_dias_gracia,
    inicial, estado, agrego_usuario, agrego_fecha, version,
    incluye_capital, incluye_interes, incluye_mora,
    saldo_capital, saldo_interes, saldo_mora, saldos
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_promesa_row.numero, (p_fecha::timestamp AT TIME ZONE 'UTC'),
    1, p_monto_enganche, p_primer_enganche, p_plazo_enganche, p_mora_enganche,
    1, p_forma_financiamiento, p_monto_financiamiento, p_plazo_financiamiento,
    p_fecha_financiamiento, p_interes_anual,
    1, p_forma_mora, p_interes_mora, p_fijo_mora, p_dias_afectos, p_dias_gracia,
    1, 1, p_agrego_usuario, now(), 1,
    0, 0, 0,
    0, 0, 0, '{}'::jsonb
  );

  -- Paso 6: INSERT t_promesa_otros -- detalle de "otros ingresos" asociados a la promesa.
  -- Si falla la validacion (tipo_otros invalido, duplicado, etc.), la excepcion se
  -- propaga y el bloque EXCEPTION de abajo revierte TODA la transaccion.
  perform cartera.fn_guardar_promesa_otros(p_cuenta, p_empresa, p_proyecto, v_promesa_row.numero, p_otros);

  -- Paso 7: Generar Plan de Pagos
  v_plan_pago_result := cartera.fn_generar_plan_pago(p_cuenta, p_empresa, p_proyecto, v_promesa_row.numero, null);
  if not coalesce((v_plan_pago_result->>'ok')::boolean, false) then
    raise exception 'No se pudo generar el plan de pagos: %', coalesce(v_plan_pago_result->>'error', 'error desconocido');
  end if;

  -- Paso 8: Generar Plan Otros (depende de que el plan de pagos ya exista)
  v_plan_otros_result := cartera.fn_generar_plan_otros(p_cuenta, p_empresa, p_proyecto, v_promesa_row.numero, null);
  if not coalesce((v_plan_otros_result->>'ok')::boolean, false) then
    raise exception 'No se pudo generar el plan de otros ingresos: %', coalesce(v_plan_otros_result->>'error', 'error desconocido');
  end if;

  -- Paso 9: si la promesa nace de una reserva activa, se trata el recibo de caja
  -- de la reserva como si fuera un pago de cuotas y se aplica a los saldos del
  -- Plan de Pagos / Plan Otros recien generados (mismo algoritmo que
  -- fn_registrar_pago_cuotas: mora -> otros -> interes -> capital).
  if v_lote_row.recibo_numero <> 0 and v_reserva_numero is not null and v_recibo_numero is not null then

    v_monto_aplicar := round(coalesce(v_recibo_monto, 0) * coalesce(v_recibo_tasa, 1), 2);

    v_aplicar_result := cartera.fn_aplicar_pago_plan(
      p_cuenta, p_empresa, p_proyecto, v_promesa_row.numero,
      v_recibo_serie, v_recibo_numero, v_monto_aplicar, p_agrego_usuario
    );

    if not coalesce((v_aplicar_result->>'ok')::boolean, false) then
      raise exception 'No se pudo aplicar el pago de la reserva al plan de pagos: %',
        coalesce(v_aplicar_result->>'error', 'error desconocido');
    end if;

  end if;

  -- Paso 10: historial del encabezado. El numero es el asignado por el correlativo.
  -- to_jsonb de la fila de t_promesa no incluye plan, parametros ni otros ingresos.
  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_promesa',
    'INSERT',
    p_cuenta,
    jsonb_build_object(
      'empresa', v_promesa_row.empresa,
      'proyecto', v_promesa_row.proyecto,
      'numero', v_promesa_row.numero
    ),
    null,
    to_jsonb(v_promesa_row),
    p_agrego_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object('ok', true, 'promesa', to_jsonb(v_promesa_row));

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);

end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_crear_promesa(
  character varying, integer, integer, bigint, character varying, date,
  bigint, integer, integer, character varying, character varying, character varying,
  numeric, numeric, numeric, numeric, numeric, integer, numeric,
  smallint, numeric, smallint, smallint, integer, smallint, smallint,
  date, numeric, integer, smallint, character varying, smallint,
  uuid, timestamp without time zone, jsonb
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_crear_promesa(
  character varying, integer, integer, bigint, character varying, date,
  bigint, integer, integer, character varying, character varying, character varying,
  numeric, numeric, numeric, numeric, numeric, integer, numeric,
  smallint, numeric, smallint, smallint, integer, smallint, smallint,
  date, numeric, integer, smallint, character varying, smallint,
  uuid, timestamp without time zone, jsonb
) TO service_role;
