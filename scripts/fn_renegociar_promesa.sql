-- Renegociación de una promesa.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Escribe t_promesa_parametros con los nombres actuales, recrea la vista
-- de la lista y deja el acceso de la tabla reconstruida.
--
-- La fecha de la renegociación (apartir_de) es el corte del saldo.
-- El saldo de enganche entra si el usuario lo incluye.
-- Ese saldo, junto con los demas rubros, es el nuevo saldo.
-- El monto de enganche sale de ese nuevo saldo. El resto es el financiamiento.
-- Si el enganche no entra, su plan abierto se conserva y no se vuelve a armar.
-- El capital abierto del financiamiento entra si el usuario lo incluye.
-- El interés y la mora entran solo en cuotas con fecha igual o anterior al corte.
-- El interés de cuotas futuras no es deuda.
-- Una cuota pagada por completo (capital, interes y mora) no puede tener
-- fecha igual o posterior al corte. Un abono que esta renegociacion
-- reduce al monto ya cobrado no cuenta como esa cuota: queda marcado
-- en t_plan_pago.renegociada. Un recibo de la promesa tampoco.
-- Lo ya cobrado se conserva. El saldo abierto pasa al nuevo financiamiento
-- y el plan nuevo se numera a continuación, con cuota nivelada.
-- La primera cuota nueva queda corriente y las siguientes pendientes.

ALTER TABLE cartera.t_plan_pago
  ADD COLUMN IF NOT EXISTS renegociada smallint NOT NULL DEFAULT 0;

DROP FUNCTION IF EXISTS cartera.fn_renegociar_promesa(
  character varying, integer, integer, bigint, date, date,
  smallint, smallint, smallint, numeric, smallint, numeric, integer,
  smallint, numeric, numeric, integer, smallint, timestamp with time zone, uuid
);

DROP FUNCTION IF EXISTS cartera.fn_renegociar_promesa(
  character varying, integer, integer, bigint, date, date,
  smallint, smallint, smallint, smallint, numeric, smallint, numeric, integer,
  smallint, numeric, numeric, integer, smallint,
  timestamp with time zone, uuid
);

CREATE OR REPLACE FUNCTION cartera.fn_renegociar_promesa(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_fecha date,
  p_fecha_pago date,
  p_incluye_enganche smallint,
  p_incluye_capital smallint,
  p_incluye_interes smallint,
  p_incluye_mora smallint,
  p_otros numeric,
  p_monto_enganche numeric,
  p_primer_enganche numeric,
  p_plazo_enganche integer,
  p_mora_enganche smallint,
  p_forma_financiamiento smallint,
  p_interes_anual numeric,
  p_plazo integer,
  p_forma_mora smallint,
  p_interes_mora numeric,
  p_fijo_mora numeric,
  p_dias_gracia integer,
  p_dias_afectos smallint,
  p_modifico_fecha timestamp with time zone,
  p_usuario uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_promesa              cartera.t_promesa%rowtype;
  v_antes                jsonb;
  v_despues              jsonb;
  v_parametro            jsonb;
  v_usuario_email        text;
  v_usuario_nombre       text;
  v_fijar_mora           smallint;
  v_forma_mora           smallint;
  v_interes_mora         numeric;
  v_fijo_mora            numeric;
  v_dias_gracia          integer;
  v_dias_afectos         smallint;
  v_cap_eng              numeric := 0;
  v_int_eng              numeric := 0;
  v_mora_eng             numeric := 0;
  v_cap_fin              numeric := 0;
  v_int_fin              numeric := 0;
  v_mora_fin             numeric := 0;
  v_saldo_capital        numeric := 0;
  v_saldo_interes        numeric := 0;
  v_saldo_mora           numeric := 0;
  v_otros                numeric := 0;
  v_monto_eng            numeric := 0;
  v_primer_eng           numeric := 0;
  v_plazo_eng            integer := 0;
  v_marca_mora           smallint := 0;
  v_fin                  numeric := 0;
  v_base_monto           numeric := 0;
  v_divisor              integer := 0;
  v_raw                  numeric := 0;
  v_regular              numeric := 0;
  v_reg_count            integer := 0;
  v_ultima               numeric := 0;
  v_reg_usadas           integer := 0;
  v_base_eng             integer := 0;
  v_reescribe_enganche   boolean := false;
  v_n_eng                integer := 0;
  v_p_eng                integer := 0;
  v_n_fin                integer := 0;
  v_p_fin                integer := 0;
  v_saldos               jsonb;
  v_monto                numeric := 0;
  v_piso_plan            date;
  v_piso_recibo          date;
  v_version              integer;
  v_row                  cartera.t_plan_pago%rowtype;
  v_pagada               boolean;
  v_abono                boolean;
  v_base                 integer;
  v_tasa                 numeric;
  v_factor               numeric;
  v_pmt                  numeric;
  v_saldo                numeric;
  v_capital              numeric;
  v_interes              numeric;
  v_fecha                date;
  v_dia                  integer;
  v_i                    integer;
  v_cuota                integer;
  v_cond_fin             smallint;
  v_cond_eng             smallint;
  v_cond_mora            smallint;
  v_param_row            cartera.t_promesa_parametros%rowtype;
begin
  if p_usuario is null then
    return jsonb_build_object('ok', false, 'error', 'Sesión no válida.');
  end if;

  if p_fecha is null then
    return jsonb_build_object('ok', false, 'error', 'La fecha es requerida.');
  end if;

  if p_forma_financiamiento <> 1 then
    return jsonb_build_object('ok', false, 'error', 'La forma de calculo no esta disponible.');
  end if;

  if p_interes_anual < 0 then
    return jsonb_build_object('ok', false, 'error', 'El interes anual debe ser mayor o igual a cero.');
  end if;

  if p_plazo is null or p_plazo < 0 or p_plazo > 600 then
    return jsonb_build_object('ok', false, 'error', 'El plazo debe estar entre 0 y 600.');
  end if;

  if p_incluye_enganche not in (0, 1) or p_incluye_capital not in (0, 1) or p_incluye_interes not in (0, 1) or p_incluye_mora not in (0, 1) then
    return jsonb_build_object('ok', false, 'error', 'Indica que saldos entran al nuevo capital.');
  end if;

  if coalesce(p_otros, 0) < 0 then
    return jsonb_build_object('ok', false, 'error', 'Otros debe ser mayor o igual a cero.');
  end if;

  select * into v_promesa
  from cartera.t_promesa
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Promesa no encontrada.');
  end if;

  if v_promesa.estado <> 1 then
    return jsonb_build_object('ok', false, 'error', 'Solo se puede renegociar una promesa vigente.');
  end if;

  if v_promesa.modifico_fecha is distinct from p_modifico_fecha then
    return jsonb_build_object('ok', false, 'error',
      'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  end if;

  if p_fecha <= v_promesa.fecha then
    return jsonb_build_object('ok', false, 'error', 'La fecha debe ser posterior a la fecha de la promesa.');
  end if;

  -- El pago de cuotas mueve capital_pagado sin tocar modifico_fecha.
  -- Estas filas quedan bloqueadas antes de leer el saldo y el piso.
  perform 1
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
  order by fecha, tipo_cuota, cuota
  for update;

  select max(fecha) into v_piso_plan
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and renegociada = 0
    and capital_pagado >= capital
    and interes_pagado >= interes
    and mora_pagado >= mora;

  if v_piso_plan is not null and p_fecha <= v_piso_plan then
    return jsonb_build_object('ok', false, 'error',
      'La fecha no puede ser igual o anterior a una cuota pagada por completo.');
  end if;

  select max(fecha) into v_piso_recibo
  from cartera.t_recibo_caja
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and estado <> 99;

  if v_piso_recibo is not null and p_fecha <= v_piso_recibo then
    return jsonb_build_object('ok', false, 'error',
      'La fecha no puede ser igual o anterior a un recibo de esta promesa.');
  end if;

  if exists (
    select 1
    from cartera.t_promesa_parametros
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and apartir_de = (p_fecha::timestamp AT TIME ZONE 'UTC')
  ) then
    return jsonb_build_object('ok', false, 'error', 'Ya existe una renegociacion en esa fecha.');
  end if;

  select
    coalesce(sum(case when tipo_cuota = 1 then greatest(capital - capital_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 1 and fecha <= p_fecha then greatest(interes - interes_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 1 and fecha <= p_fecha then greatest(mora - mora_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 2 then greatest(capital - capital_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 2 and fecha <= p_fecha then greatest(interes - interes_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 2 and fecha <= p_fecha then greatest(mora - mora_pagado, 0) else 0 end), 0),
    (count(*) filter (where tipo_cuota = 1))::integer,
    (count(*) filter (where tipo_cuota = 1 and capital_pagado >= capital and interes_pagado >= interes and mora_pagado >= mora))::integer,
    (count(*) filter (where tipo_cuota = 2))::integer,
    (count(*) filter (where tipo_cuota = 2 and capital_pagado >= capital and interes_pagado >= interes and mora_pagado >= mora))::integer
  into v_cap_eng, v_int_eng, v_mora_eng, v_cap_fin, v_int_fin, v_mora_fin, v_n_eng, v_p_eng, v_n_fin, v_p_fin
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa;

  v_cap_eng := round(v_cap_eng, 2);
  v_int_eng := round(v_int_eng, 2);
  v_mora_eng := round(v_mora_eng, 2);
  v_cap_fin := round(v_cap_fin, 2);
  v_int_fin := round(v_int_fin, 2);
  v_mora_fin := round(v_mora_fin, 2);
  v_saldo_capital := round(v_cap_eng + v_cap_fin, 2);
  v_saldo_interes := round(v_int_eng + v_int_fin, 2);
  v_saldo_mora := round(v_mora_eng + v_mora_fin, 2);
  v_saldos := jsonb_build_object(
    'enganche', jsonb_build_object(
      'capital', v_cap_eng, 'interes', v_int_eng, 'mora', v_mora_eng,
      'total', round(v_cap_eng + v_int_eng + v_mora_eng, 2),
      'pagadas', v_p_eng, 'cuotas', v_n_eng
    ),
    'financiamiento', jsonb_build_object(
      'capital', v_cap_fin, 'interes', v_int_fin, 'mora', v_mora_fin,
      'total', round(v_cap_fin + v_int_fin + v_mora_fin, 2),
      'pagadas', v_p_fin, 'cuotas', v_n_fin
    ),
    'total', jsonb_build_object(
      'capital', v_saldo_capital, 'interes', v_saldo_interes, 'mora', v_saldo_mora,
      'total', round(v_saldo_capital + v_saldo_interes + v_saldo_mora, 2),
      'pagadas', v_p_eng + v_p_fin, 'cuotas', v_n_eng + v_n_fin
    ),
    'otros', round(coalesce(p_otros, 0), 2),
    'incluye_enganche', p_incluye_enganche
  );
  v_otros := round(coalesce(p_otros, 0), 2);
  v_monto := round(
    case when p_incluye_enganche = 1 then round(v_cap_eng + v_int_eng + v_mora_eng, 2) else 0 end
    + case when p_incluye_capital = 1 then v_cap_fin else 0 end
    + case when p_incluye_interes = 1 then v_int_fin else 0 end
    + case when p_incluye_mora = 1 then v_mora_fin else 0 end
    + v_otros
  , 2);

  if v_monto <= 0 then
    return jsonb_build_object('ok', false, 'error', 'El nuevo saldo a financiar debe ser mayor que cero.');
  end if;

  if p_incluye_enganche = 1 and round(v_cap_eng + v_int_eng + v_mora_eng, 2) > 0 then
    v_reescribe_enganche := true;
    v_monto_eng := round(coalesce(p_monto_enganche, 0), 2);
    v_primer_eng := round(coalesce(p_primer_enganche, 0), 2);
    v_plazo_eng := coalesce(p_plazo_enganche, 0);
    v_marca_mora := case when coalesce(p_mora_enganche, 0) = 1 then 1 else 0 end;
    if v_monto_eng < 0 then
      return jsonb_build_object('ok', false, 'error', 'El monto de enganche debe ser mayor o igual a cero.');
    end if;
    if v_monto_eng > v_monto then
      return jsonb_build_object('ok', false, 'error', 'El monto de enganche no puede ser mayor al nuevo saldo.');
    end if;
    if v_monto_eng = 0 then
      v_primer_eng := 0;
      v_plazo_eng := 0;
    else
      if v_primer_eng < 0 or v_primer_eng > v_monto_eng then
        return jsonb_build_object('ok', false, 'error', 'El primer pago no puede ser mayor al monto de enganche.');
      end if;
      if v_plazo_eng < 1 or v_plazo_eng > 600 then
        return jsonb_build_object('ok', false, 'error', 'El plazo de enganche debe ser mayor a cero cuando el monto de enganche es mayor a cero.');
      end if;
      if v_primer_eng = v_monto_eng and v_plazo_eng <> 1 then
        return jsonb_build_object('ok', false, 'error', 'El plazo de enganche debe ser 1 cuando el primer pago cubre el monto.');
      end if;
      if v_primer_eng > 0 and v_primer_eng < v_monto_eng and v_plazo_eng < 2 then
        return jsonb_build_object('ok', false, 'error', 'El plazo de enganche debe ser mayor a uno cuando queda saldo despues del primer pago.');
      end if;
    end if;
  end if;

  v_fin := round(v_monto - case when v_reescribe_enganche then v_monto_eng else 0 end, 2);
  v_saldos := v_saldos || jsonb_build_object(
    'nuevo_saldo', v_monto,
    'nuevo_enganche', jsonb_build_object(
      'monto', case when v_reescribe_enganche then v_monto_eng else 0 end,
      'primer', case when v_reescribe_enganche then v_primer_eng else 0 end,
      'plazo', case when v_reescribe_enganche then v_plazo_eng else 0 end,
      'mora', case when v_reescribe_enganche then v_marca_mora else 0 end
    )
  );

  if v_fin > 0 and p_fecha_pago is null then
    return jsonb_build_object('ok', false, 'error', 'La fecha de pago es requerida.');
  end if;

  if v_fin > 0 and p_fecha_pago < p_fecha then
    return jsonb_build_object('ok', false, 'error', 'La fecha de pago no puede ser anterior a la renegociacion.');
  end if;

  if v_fin > 0 and (p_plazo < 1 or p_plazo > 600) then
    return jsonb_build_object('ok', false, 'error', 'El plazo debe estar entre 1 y 600.');
  end if;

  select fijar_parametros_mora, forma_mora, interes_mora, fijo_mora, dias_gracia, dias_afectos
    into v_fijar_mora, v_forma_mora, v_interes_mora, v_fijo_mora, v_dias_gracia, v_dias_afectos
  from cartera.t_proyecto
  where cuenta = p_cuenta
    and empresa = p_empresa
    and codigo = p_proyecto;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Proyecto no encontrado.');
  end if;

  if coalesce(v_fijar_mora, 0) = 0 then
    v_forma_mora := coalesce(v_promesa.forma_mora, 0);
    v_interes_mora := coalesce(v_promesa.interes_mora, 0);
    v_fijo_mora := coalesce(v_promesa.fijo_mora, 0);
    v_dias_gracia := coalesce(v_promesa.dias_gracia, 0);
    v_dias_afectos := coalesce(v_promesa.dias_afectos, 0);
  else
    v_forma_mora := coalesce(p_forma_mora, 0);
    v_interes_mora := greatest(coalesce(p_interes_mora, 0), 0);
    v_fijo_mora := greatest(coalesce(p_fijo_mora, 0), 0);
    v_dias_gracia := greatest(coalesce(p_dias_gracia, 0), 0);
    v_dias_afectos := case when coalesce(p_dias_afectos, 0) = 1 then 1 else 0 end;
  end if;

  v_fijo_mora := greatest(coalesce(v_fijo_mora, 0), 0);
  if v_fijo_mora <> trunc(v_fijo_mora) then
    return jsonb_build_object('ok', false, 'error', 'El monto de mora debe ser un numero entero.');
  end if;
  if v_fijo_mora > 32767 then
    return jsonb_build_object('ok', false, 'error', 'El monto de mora no cabe en la promesa.');
  end if;
  if v_fijo_mora >= 1 then
    v_interes_mora := 0;
  else
    v_fijo_mora := 0;
  end if;

  begin
    select au.email into v_usuario_email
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

  if not exists (
    select 1 from cartera.t_promesa_parametros
    where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and promesa = p_promesa
  ) then
    insert into cartera.t_promesa_parametros (
      cuenta, empresa, proyecto, promesa, apartir_de,
      enganche_condiciones, enganche_monto, enganche_primer, enganche_plazo, enganche_mora,
      financiamiento_condiciones, financiamiento_forma, financiamiento_monto, financiamiento_plazo,
      financiamiento_fecha_primera_cuota, financiamiento_tasa_interes,
      mora_condiciones, mora_forma, mora_tasa_interes, mora_fijo, mora_dias_afectos, mora_dias_gracia,
      inicial, estado, agrego_usuario, agrego_fecha, version
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_promesa, (v_promesa.fecha::timestamp AT TIME ZONE 'UTC'),
      1, v_promesa.monto_enganche, v_promesa.primer_enganche, v_promesa.plazo_enganche, v_promesa.mora_enganche,
      1, v_promesa.forma_financiamiento, v_promesa.monto_financiamiento, v_promesa.plazo_financiamiento,
      coalesce(v_promesa.fecha_financiamiento, DATE '1900-01-01'), v_promesa.interes_anual,
      1, v_promesa.forma_mora, v_promesa.interes_mora, v_promesa.fijo_mora, v_promesa.dias_afectos, v_promesa.dias_gracia,
      1, 1, p_usuario, now(), 1
    );
  end if;

  select coalesce(max(version), 0) + 1
    into v_version
  from cartera.t_promesa_parametros
  where cuenta = p_cuenta and empresa = p_empresa and proyecto = p_proyecto and promesa = p_promesa;

  v_cond_fin := case
    when v_promesa.forma_financiamiento is distinct from p_forma_financiamiento
      or v_promesa.interes_anual is distinct from p_interes_anual
      or v_promesa.plazo_financiamiento is distinct from p_plazo
      or v_promesa.monto_financiamiento is distinct from v_fin
      or (v_fin > 0 and v_promesa.fecha_financiamiento is distinct from p_fecha_pago)
    then 1 else 0 end;
  v_cond_eng := case
    when v_reescribe_enganche and (
      v_promesa.monto_enganche is distinct from v_monto_eng
      or v_promesa.primer_enganche is distinct from v_primer_eng
      or v_promesa.plazo_enganche is distinct from v_plazo_eng
      or v_promesa.mora_enganche is distinct from v_marca_mora
    )
    then 1 else 0 end;
  v_cond_mora := case
    when v_promesa.forma_mora is distinct from v_forma_mora
      or v_promesa.interes_mora is distinct from v_interes_mora
      or v_promesa.fijo_mora is distinct from v_fijo_mora
      or v_promesa.dias_gracia is distinct from v_dias_gracia
      or v_promesa.dias_afectos is distinct from v_dias_afectos
    then 1 else 0 end;

  v_antes := to_jsonb(v_promesa);

  update cartera.t_promesa
  set forma_financiamiento = p_forma_financiamiento,
      interes_anual = p_interes_anual,
      plazo_financiamiento = p_plazo,
      monto_financiamiento = v_fin,
      monto_enganche = case when v_reescribe_enganche then v_monto_eng else monto_enganche end,
      primer_enganche = case when v_reescribe_enganche then v_primer_eng else primer_enganche end,
      plazo_enganche = case when v_reescribe_enganche then v_plazo_eng else plazo_enganche end,
      mora_enganche = case when v_reescribe_enganche then v_marca_mora else mora_enganche end,
      fecha_financiamiento = case when v_fin > 0 then p_fecha_pago else fecha_financiamiento end,
      forma_mora = v_forma_mora,
      interes_mora = v_interes_mora,
      fijo_mora = v_fijo_mora::smallint,
      dias_gracia = v_dias_gracia,
      dias_afectos = v_dias_afectos,
      modifico_usuario = p_usuario,
      modifico_fecha = now()
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa
    and modifico_fecha is not distinct from p_modifico_fecha
  returning * into v_promesa;

  if not found then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;

  v_despues := to_jsonb(v_promesa);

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
    p_cuenta, p_empresa, p_proyecto, p_promesa, (p_fecha::timestamp AT TIME ZONE 'UTC'),
    v_cond_eng, v_promesa.monto_enganche, v_promesa.primer_enganche, v_promesa.plazo_enganche, v_promesa.mora_enganche,
    v_cond_fin, p_forma_financiamiento, v_fin, p_plazo,
    case when v_fin > 0 then p_fecha_pago else DATE '1900-01-01' end, p_interes_anual,
    v_cond_mora, v_forma_mora, v_interes_mora, v_fijo_mora, v_dias_afectos, v_dias_gracia,
    0, 1, p_usuario, now(), v_version,
    p_incluye_capital, p_incluye_interes, p_incluye_mora,
    v_saldo_capital, v_saldo_interes, v_saldo_mora, v_saldos
  )
  returning * into v_param_row;

  v_parametro := to_jsonb(v_param_row);

  for v_row in
    select *
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
    for update
  loop
    if v_row.tipo_cuota = 1 and not v_reescribe_enganche then
      continue;
    end if;

    v_pagada := v_row.capital_pagado >= v_row.capital
      and v_row.interes_pagado >= v_row.interes
      and v_row.mora_pagado >= v_row.mora;
    v_abono := v_row.capital_pagado > 0
      or v_row.interes_pagado > 0
      or v_row.mora_pagado > 0
      or exists (
        select 1
        from cartera.t_plan_otros o
        where o.cuenta = v_row.cuenta
          and o.empresa = v_row.empresa
          and o.proyecto = v_row.proyecto
          and o.promesa = v_row.promesa
          and o.tipo_cuota = v_row.tipo_cuota
          and o.cuota = v_row.cuota
          and o.monto_pagado > 0
      );

    if v_pagada then
      null;
    elsif v_abono then
      update cartera.t_plan_pago
      set capital = capital_pagado,
          interes = interes_pagado,
          mora = mora_pagado,
          renegociada = 1,
          estado = case when exists (
            select 1
            from cartera.t_plan_otros o
            where o.cuenta = t_plan_pago.cuenta
              and o.empresa = t_plan_pago.empresa
              and o.proyecto = t_plan_pago.proyecto
              and o.promesa = t_plan_pago.promesa
              and o.tipo_cuota = t_plan_pago.tipo_cuota
              and o.cuota = t_plan_pago.cuota
              and o.monto > o.monto_pagado
          ) then 0 else 2 end,
          modifico_fecha = now()
      where cuenta = v_row.cuenta
        and empresa = v_row.empresa
        and proyecto = v_row.proyecto
        and promesa = v_row.promesa
        and fecha = v_row.fecha
        and tipo_cuota = v_row.tipo_cuota
        and cuota = v_row.cuota;
    else
      delete from cartera.t_plan_otros
      where cuenta = v_row.cuenta
        and empresa = v_row.empresa
        and proyecto = v_row.proyecto
        and promesa = v_row.promesa
        and tipo_cuota = v_row.tipo_cuota
        and cuota = v_row.cuota
        and monto_pagado = 0;

      delete from cartera.t_plan_pago
      where cuenta = v_row.cuenta
        and empresa = v_row.empresa
        and proyecto = v_row.proyecto
        and promesa = v_row.promesa
        and fecha = v_row.fecha
        and tipo_cuota = v_row.tipo_cuota
        and cuota = v_row.cuota;
    end if;
  end loop;

  if v_reescribe_enganche and v_monto_eng > 0 then
    select coalesce(max(cuota), 0)
      into v_base_eng
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and tipo_cuota = 1;

    v_base_monto := case when v_primer_eng > 0 then round(v_monto_eng - v_primer_eng, 2) else v_monto_eng end;
    v_divisor := case when v_primer_eng > 0 then v_plazo_eng - 1 else v_plazo_eng end;
    v_regular := 0;
    v_reg_count := 0;
    v_ultima := 0;
    if v_divisor > 0 then
      v_raw := v_base_monto / v_divisor;
      v_regular := trunc(v_raw, 2);
      if abs(v_raw - v_regular) < 0.000000001 then
        v_reg_count := v_divisor;
      else
        v_reg_count := v_divisor - 1;
        v_ultima := round(v_base_monto - v_regular * v_reg_count, 2);
      end if;
    end if;

    v_reg_usadas := 0;
    v_fecha := p_fecha;
    v_dia := extract(day from p_fecha)::integer;
    for v_i in 1..v_plazo_eng loop
      if v_primer_eng > 0 and v_i = 1 then
        v_capital := v_primer_eng;
      else
        v_reg_usadas := v_reg_usadas + 1;
        if v_ultima > 0 and v_reg_usadas > v_reg_count then
          v_capital := v_ultima;
        else
          v_capital := v_regular;
        end if;
      end if;
      v_cuota := v_base_eng + v_i;

      insert into cartera.t_plan_pago (
        cuenta, empresa, proyecto, promesa, fecha, tipo_cuota, cuota,
        capital, capital_pagado, interes, interes_pagado, mora, mora_pagado, otros, estado, modifico_fecha
      ) values (
        p_cuenta, p_empresa, p_proyecto, p_promesa, v_fecha, 1, v_cuota,
        v_capital, 0, 0, 0, 0, 0, 0, case when v_i = 1 then 0 else 3 end, now()
      );

      v_fecha := cartera.fn_plan_pago_sumar_mes(v_fecha, v_dia);
    end loop;
  end if;

  v_pmt := 0;
  if v_fin > 0 then
  select coalesce(max(cuota), 0)
    into v_base
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and tipo_cuota = 2;

  v_tasa := p_interes_anual / 100 / 12;
  if v_tasa = 0 then
    v_pmt := round(v_fin / p_plazo, 2);
  else
    v_factor := power(1 + v_tasa, p_plazo::numeric);
    v_pmt := round(v_fin * v_tasa * v_factor / (v_factor - 1), 2);
  end if;

  v_saldo := round(v_fin, 2);
  v_fecha := p_fecha_pago;
  v_dia := extract(day from p_fecha_pago)::integer;

  for v_i in 1..p_plazo loop
    v_interes := round(v_saldo * v_tasa, 2);
    if v_i = p_plazo then
      v_capital := round(v_saldo, 2);
    else
      v_capital := round(v_pmt - v_interes, 2);
    end if;
    v_cuota := v_base + v_i;

    insert into cartera.t_plan_pago (
      cuenta, empresa, proyecto, promesa, fecha, tipo_cuota, cuota,
      capital, capital_pagado, interes, interes_pagado, mora, mora_pagado, otros, estado, modifico_fecha
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_promesa, v_fecha, 2, v_cuota,
      v_capital, 0, v_interes, 0, 0, 0, 0, case when v_i = 1 then 0 else 3 end, now()
    );

    v_saldo := round(v_saldo - v_capital, 2);
    v_fecha := cartera.fn_plan_pago_sumar_mes(v_fecha, v_dia);
  end loop;
  end if;

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_promesa',
    'UPDATE',
    p_cuenta,
    jsonb_build_object('empresa', p_empresa, 'proyecto', p_proyecto, 'numero', p_promesa),
    v_antes,
    v_despues,
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  insert into cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) values (
    't_promesa_parametros',
    'INSERT',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'promesa', p_promesa,
      'apartir_de', p_fecha
    ),
    null,
    v_parametro,
    p_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  return jsonb_build_object(
    'ok', true,
    'monto', v_fin,
    'plazo', p_plazo,
    'cuota', v_pmt,
    'apartir_de', p_fecha,
    'version', v_version
  );

exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

DROP FUNCTION IF EXISTS cartera.fn_renegociar_promesa(
  character varying, integer, integer, bigint, date, date,
  smallint, smallint, smallint, smallint, numeric, integer,
  smallint, numeric, numeric, integer, smallint,
  timestamp with time zone, uuid
);

REVOKE EXECUTE ON FUNCTION cartera.fn_renegociar_promesa(
  character varying, integer, integer, bigint, date, date,
  smallint, smallint, smallint, smallint, numeric,
  numeric, numeric, integer, smallint,
  smallint, numeric, integer,
  smallint, numeric, numeric, integer, smallint,
  timestamp with time zone, uuid
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_renegociar_promesa(
  character varying, integer, integer, bigint, date, date,
  smallint, smallint, smallint, smallint, numeric,
  numeric, numeric, integer, smallint,
  smallint, numeric, integer,
  smallint, numeric, numeric, integer, smallint,
  timestamp with time zone, uuid
) TO service_role;

DROP VIEW IF EXISTS cartera.v_renegociacion_lista;
CREATE VIEW cartera.v_renegociacion_lista
WITH (security_invoker = true) AS
SELECT
  pp.cuenta,
  pp.empresa,
  pp.proyecto,
  pp.promesa,
  pp.apartir_de,
  pp.enganche_condiciones,
  pp.enganche_monto,
  pp.enganche_primer,
  pp.enganche_plazo,
  pp.enganche_mora,
  pp.financiamiento_forma,
  pp.financiamiento_monto,
  pp.financiamiento_plazo,
  pp.financiamiento_fecha_primera_cuota,
  pp.financiamiento_tasa_interes,
  pp.mora_forma,
  pp.mora_tasa_interes,
  pp.mora_fijo,
  pp.mora_dias_afectos,
  pp.mora_dias_gracia,
  pp.version,
  pp.estado,
  pp.incluye_capital,
  pp.incluye_interes,
  pp.incluye_mora,
  pp.saldo_capital,
  pp.saldo_interes,
  pp.saldo_mora,
  pp.saldos,
  pr.moneda,
  pr.manzana,
  pr.lote,
  emp.nombre AS empresa_nombre,
  pry.nombre AS proyecto_nombre,
  cli.nombre AS cliente_nombre
FROM cartera.t_promesa_parametros pp
INNER JOIN cartera.t_promesa pr
  ON pr.cuenta = pp.cuenta
 AND pr.empresa = pp.empresa
 AND pr.proyecto = pp.proyecto
 AND pr.numero = pp.promesa
INNER JOIN cartera.t_empresa emp
  ON emp.cuenta = pp.cuenta AND emp.codigo = pp.empresa
INNER JOIN cartera.t_proyecto pry
  ON pry.cuenta = pp.cuenta AND pry.empresa = pp.empresa AND pry.codigo = pp.proyecto
LEFT JOIN cartera.t_cliente cli
  ON pr.cliente > 0
 AND cli.cuenta = pr.cuenta
 AND cli.empresa = pr.empresa
 AND cli.proyecto = pr.proyecto
 AND cli.codigo = pr.cliente
WHERE pp.inicial = 0;

REVOKE ALL ON TABLE cartera.v_renegociacion_lista FROM PUBLIC;
GRANT SELECT ON TABLE cartera.v_renegociacion_lista TO authenticated, service_role;

-- La tabla se reconstruyó: perdió GRANT y las políticas. service_role
-- ignora RLS, pero sin GRANT el SELECT responde 42501.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE cartera.t_promesa_parametros TO authenticated;
GRANT ALL ON TABLE cartera.t_promesa_parametros TO service_role;

ALTER TABLE cartera.t_promesa_parametros ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  nombre text;
BEGIN
  FOR nombre IN
    SELECT p.polname
    FROM pg_policy AS p
    JOIN pg_class AS c ON c.oid = p.polrelid
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'cartera'
      AND c.relname = 't_promesa_parametros'
  LOOP
    EXECUTE format('DROP POLICY %I ON cartera.t_promesa_parametros', nombre);
  END LOOP;
END $$;

CREATE POLICY t_promesa_parametros_cuenta_select ON cartera.t_promesa_parametros
  FOR SELECT TO authenticated
  USING (cuenta = cartera.fn_cuenta_del_usuario());

CREATE POLICY t_promesa_parametros_menu_insert ON cartera.t_promesa_parametros
  FOR INSERT TO authenticated
  WITH CHECK (cuenta = cartera.fn_cuenta_del_usuario() AND cartera.fn_puede('PRE.OPE', 'agregar'));

CREATE POLICY t_promesa_parametros_menu_update ON cartera.t_promesa_parametros
  FOR UPDATE TO authenticated
  USING (cuenta = cartera.fn_cuenta_del_usuario() AND cartera.fn_puede('PRE.OPE', 'modificar'))
  WITH CHECK (cuenta = cartera.fn_cuenta_del_usuario() AND cartera.fn_puede('PRE.OPE', 'modificar'));

CREATE POLICY t_promesa_parametros_menu_delete ON cartera.t_promesa_parametros
  FOR DELETE TO authenticated
  USING (cuenta = cartera.fn_cuenta_del_usuario() AND cartera.fn_puede('PRE.OPE', 'eliminar'));

INSERT INTO cartera.t_menu (
  indice, menu_array, nombre, tipo_pantalla, mantenimiento, agregar, modificar, eliminar, consultar
) VALUES (
  'REN.OPE', 'Promesas', 'Renegociaciones', 0, 0, 1, 0, 0, 1
)
ON CONFLICT (indice) DO UPDATE
SET menu_array = EXCLUDED.menu_array,
    nombre = EXCLUDED.nombre,
    mantenimiento = EXCLUDED.mantenimiento,
    agregar = EXCLUDED.agregar,
    consultar = EXCLUDED.consultar;
