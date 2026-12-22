-- Reconstrucción del Plan de Pagos.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Después hay que volver a correr fn_crear_promesa, fn_renegociar_promesa
-- y fn_registrar_pago_cuotas: las tres llaman a esta función.
--
-- Arma el plan desde cero y reaplica la historia en orden de fecha.
--   1. La versión inicial de t_promesa_parametros arma enganche y financiamiento.
--   2. Cada renegociación posterior se aplica en su fecha. Lo ya cobrado se conserva.
--      El saldo abierto se vuelve a calcular con los indicadores guardados
--      (incluye enganche, capital, interés, mora y el monto de otros).
--      El plazo, la tasa, la primera cuota y el enganche negociado salen de esa versión.
--   3. Los recibos activos se aplican por fecha. El pago de cuotas cubre
--      mora, otros, interés y capital. El abono a capital cancela primero
--      el capital de enganche pendiente, deja el resto en una cuota tipo 3
--      ya pagada y reconstruye el financiamiento. abono_capital = 1
--      conserva el valor de la cuota y reduce el plazo.
--      abono_capital = 2 conserva el plazo restante y reduce el valor de la cuota.
--      El monto y la fecha del recibo no cambian.
--   4. La mora se calcula antes de cada recibo y otra vez al cierre.
--   5. Las cuotas vencidas quedan atrasadas y la del mes queda corriente.
--
-- La forma de cálculo distinta de cuota nivelada no entra.
--
-- Fechas. El día ancla es el de la primera cuota. Febrero queda en 28.
-- El día 31 en abril, junio, septiembre y noviembre queda en 30.
-- El enganche redondea cada cuota intermedia a centavos sobre el cociente
-- original y la última se lleva el residuo.
-- La cuota nivelada usa la fórmula estándar, redondeada a centavos.
-- El interés de cada mes es saldo por tasa mensual, a centavos.
-- En la última cuota el capital es el saldo que queda.

ALTER TABLE cartera.t_plan_pago
  ADD COLUMN IF NOT EXISTS renegociada smallint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION cartera.fn_plan_pago_sumar_mes(p_fecha date, p_dia integer)
RETURNS date
LANGUAGE plpgsql
IMMUTABLE
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_dia integer;
  v_mes integer;
  v_ano integer;
begin
  v_dia := p_dia;
  v_mes := extract(month from p_fecha)::integer + 1;
  v_ano := extract(year from p_fecha)::integer;
  if v_mes = 13 then
    v_mes := 1;
    v_ano := v_ano + 1;
  end if;
  if v_mes = 2 and v_dia >= 29 then
    v_dia := 28;
  end if;
  if v_dia = 31 and v_mes in (4, 6, 9, 11) then
    v_dia := 30;
  end if;
  return make_date(v_ano, v_mes, v_dia);
end;
$function$;

CREATE OR REPLACE FUNCTION cartera.fn_plan_pago_insertar_enganche(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_monto numeric,
  p_primer numeric,
  p_plazo integer,
  p_fecha date,
  p_estado_primera smallint
) RETURNS void
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_monto numeric;
  v_primer numeric;
  v_total numeric;
  v_divisor integer;
  v_capital numeric;
  v_base integer;
  v_fecha date;
  v_dia integer;
  v_i integer;
begin
  v_monto := round(coalesce(p_monto, 0), 2);
  v_primer := round(coalesce(p_primer, 0), 2);
  if v_monto <= 0 then
    return;
  end if;
  if p_plazo is null or p_plazo < 1 then
    raise exception 'El plazo de enganche debe ser mayor a cero cuando el monto de enganche es mayor a cero.';
  end if;

  select coalesce(max(cuota), 0)
    into v_base
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and tipo_cuota = 1;

  v_total := v_monto;
  v_divisor := p_plazo;
  v_fecha := p_fecha;
  v_dia := extract(day from p_fecha)::integer;

  for v_i in 1..p_plazo loop
    if v_i > 1 then
      v_fecha := cartera.fn_plan_pago_sumar_mes(v_fecha, v_dia);
    end if;
    if v_i = 1 and v_primer > 0 then
      v_capital := v_primer;
      v_total := round(v_total - v_capital, 2);
      v_divisor := v_divisor - 1;
    elsif v_i < p_plazo then
      v_capital := round((v_monto - v_primer) / v_divisor, 2);
      v_total := round(v_total - v_capital, 2);
    else
      v_capital := v_total;
      v_total := 0;
    end if;

    insert into cartera.t_plan_pago (
      cuenta, empresa, proyecto, promesa, fecha, tipo_cuota, cuota,
      capital, capital_pagado, interes, interes_pagado, mora, mora_pagado,
      otros, estado, renegociada, modifico_fecha
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_promesa, v_fecha, 1, v_base + v_i,
      v_capital, 0, 0, 0, 0, 0,
      0, case when v_i = 1 then p_estado_primera else 3 end, 0, now()
    );
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION cartera.fn_plan_pago_insertar_financiamiento(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_monto numeric,
  p_plazo integer,
  p_tasa_anual numeric,
  p_fecha date,
  p_estado_primera smallint
) RETURNS void
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_total numeric;
  v_tasa numeric;
  v_factor numeric;
  v_cuota numeric;
  v_capital numeric;
  v_interes numeric;
  v_base integer;
  v_fecha date;
  v_dia integer;
  v_i integer;
begin
  v_total := round(coalesce(p_monto, 0), 2);
  if v_total <= 0 then
    return;
  end if;
  if p_plazo is null or p_plazo < 1 then
    raise exception 'El plazo debe estar entre 1 y 600.';
  end if;
  if coalesce(p_tasa_anual, 0) < 0 then
    raise exception 'El interes anual debe ser mayor o igual a cero.';
  end if;

  v_tasa := coalesce(p_tasa_anual, 0) / 1200;
  if v_tasa > 0 then
    v_factor := power(1 + v_tasa, p_plazo::numeric);
    v_cuota := round((v_total * v_tasa) / (1 - (1 / v_factor)), 2);
  else
    v_cuota := round(v_total / p_plazo, 2);
  end if;

  select coalesce(max(cuota), 0)
    into v_base
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and tipo_cuota = 2;

  v_fecha := p_fecha;
  v_dia := extract(day from p_fecha)::integer;

  for v_i in 1..p_plazo loop
    if v_i > 1 then
      v_fecha := cartera.fn_plan_pago_sumar_mes(v_fecha, v_dia);
    end if;
    if v_i < p_plazo then
      v_interes := case when v_tasa > 0 then round(v_total * v_tasa, 2) else 0 end;
      v_capital := round(v_cuota - v_interes, 2);
      v_total := round(v_total - v_capital, 2);
    else
      v_interes := case when v_tasa > 0 then round(v_total * v_tasa, 2) else 0 end;
      v_capital := v_total;
      v_total := 0;
    end if;

    insert into cartera.t_plan_pago (
      cuenta, empresa, proyecto, promesa, fecha, tipo_cuota, cuota,
      capital, capital_pagado, interes, interes_pagado, mora, mora_pagado,
      otros, estado, renegociada, modifico_fecha
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_promesa, v_fecha, 2, v_base + v_i,
      v_capital, 0, v_interes, 0, 0, 0,
      0, case when v_i = 1 then p_estado_primera else 3 end, 0, now()
    );
  end loop;
end;
$function$;

-- Cuelga otros ingresos de las cuotas de financiamiento que todavía no los tienen.
-- p_enganche es el enganche de la versión de parámetros que está vigente en ese momento.
CREATE OR REPLACE FUNCTION cartera.fn_plan_pago_generar_otros(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_enganche numeric
) RETURNS void
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_valor numeric;
  v_subsidio numeric;
  v_enganche numeric;
  v_otro record;
  v_cuota record;
  v_monto numeric;
  v_acumulado numeric;
  v_capital_acum numeric;
  v_desde date;
  v_hasta date;
  v_aplica boolean;
begin
  select valor_lote, subsidio
    into v_valor, v_subsidio
  from cartera.t_promesa
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa;

  v_valor := coalesce(v_valor, 0);
  v_subsidio := coalesce(v_subsidio, 0);
  v_enganche := round(coalesce(p_enganche, 0), 2);

  delete from cartera.t_plan_otros o
  where o.cuenta = p_cuenta
    and o.empresa = p_empresa
    and o.proyecto = p_proyecto
    and o.promesa = p_promesa
    and not exists (
      select 1
      from cartera.t_plan_pago p
      where p.cuenta = o.cuenta
        and p.empresa = o.empresa
        and p.proyecto = o.proyecto
        and p.promesa = o.promesa
        and p.tipo_cuota = o.tipo_cuota
        and p.cuota = o.cuota
    );

  if exists (
    select 1
    from cartera.t_promesa_otros o
    where o.cuenta = p_cuenta
      and o.empresa = p_empresa
      and o.proyecto = p_proyecto
      and o.promesa = p_promesa
      and not exists (
        select 1
        from cartera.t_tipo_ingreso t
        where t.cuenta = o.cuenta
          and t.empresa = o.empresa
          and t.proyecto = o.proyecto
          and t.codigo = o.tipo_otros
      )
  ) then
    raise exception 'Tipo de ingreso no encontrado.';
  end if;

  for v_otro in
    select o.secuencia, o.monto, o.hasta_monto, o.apartir_de, o.aplicar_hasta, t.forma_pago
    from cartera.t_promesa_otros o
    join cartera.t_tipo_ingreso t
      on t.cuenta = o.cuenta
     and t.empresa = o.empresa
     and t.proyecto = o.proyecto
     and t.codigo = o.tipo_otros
    where o.cuenta = p_cuenta
      and o.empresa = p_empresa
      and o.proyecto = p_proyecto
      and o.promesa = p_promesa
    order by o.secuencia
  loop
    if v_otro.forma_pago not in (1, 2, 3, 4, 5) then
      raise exception 'La forma de calculo de otros ingresos no esta disponible.';
    end if;

    v_acumulado := 0;
    v_capital_acum := 0;
    v_desde := v_otro.apartir_de;
    v_hasta := v_otro.aplicar_hasta;

    for v_cuota in
      select fecha, tipo_cuota, cuota, capital
      from cartera.t_plan_pago
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and tipo_cuota = 2
      order by fecha, cuota
    loop
      v_aplica := (v_desde is null or v_desde = date '1900-01-01' or v_cuota.fecha >= v_desde)
              and (v_hasta is null or v_hasta = date '1900-01-01' or v_cuota.fecha <= v_hasta);

      v_monto := 0;
      if v_aplica and (coalesce(v_otro.hasta_monto, 0) = 0 or coalesce(v_otro.hasta_monto, 0) > v_acumulado) then
        v_monto := case v_otro.forma_pago
          when 1 then round(v_otro.monto, 2)
          when 2 then round(v_valor * v_otro.monto / 100 / 12, 2)
          when 3 then round((v_valor - v_enganche) * v_otro.monto / 100 / 12, 2)
          when 4 then round((v_valor - v_enganche - v_subsidio - v_capital_acum) * v_otro.monto / 100 / 12, 2)
          when 5 then round(v_cuota.capital * v_otro.monto / 100, 2)
        end;
        if coalesce(v_otro.hasta_monto, 0) > 0 and (v_acumulado + v_monto) > v_otro.hasta_monto then
          v_monto := round(v_otro.hasta_monto - v_acumulado, 2);
        end if;
        v_acumulado := round(v_acumulado + v_monto, 2);
      end if;

      v_capital_acum := round(v_capital_acum + v_cuota.capital, 2);

      if v_monto > 0 and not exists (
        select 1
        from cartera.t_plan_otros x
        where x.cuenta = p_cuenta
          and x.empresa = p_empresa
          and x.proyecto = p_proyecto
          and x.promesa = p_promesa
          and x.tipo_cuota = v_cuota.tipo_cuota
          and x.cuota = v_cuota.cuota
          and x.secuencia = v_otro.secuencia
      ) then
        insert into cartera.t_plan_otros (
          cuenta, empresa, proyecto, promesa, fecha, tipo_cuota, cuota, secuencia, monto, monto_pagado
        ) values (
          p_cuenta, p_empresa, p_proyecto, p_promesa, v_cuota.fecha, v_cuota.tipo_cuota, v_cuota.cuota,
          v_otro.secuencia, v_monto, 0
        );
      end if;
    end loop;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION cartera.fn_plan_pago_calcular_mora(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_fecha date
) RETURNS void
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_auto smallint;
  v_inicio date;
  v_antes smallint;
  v_minimo numeric;
  v_mora_enganche smallint;
  v_cuota record;
  v_param record;
  v_otros numeric;
  v_otros_cuota numeric;
  v_pendiente numeric;
  v_tasa numeric;
  v_fijo numeric;
  v_mora numeric;
  v_mora_mes numeric;
  v_total numeric;
  v_cursor date;
  v_corte date;
  v_dias integer;
  v_dias_mes integer;
  v_vueltas integer;
begin
  select c.mora_automatica, c.inicio_calculo_mora, c.calcular_mora_antes, c.minimo_mora, p.mora_enganche
    into v_auto, v_inicio, v_antes, v_minimo, v_mora_enganche
  from cartera.t_proyecto c
  join cartera.t_promesa p
    on p.cuenta = c.cuenta
   and p.empresa = c.empresa
   and p.proyecto = c.codigo
  where p.cuenta = p_cuenta
    and p.empresa = p_empresa
    and p.proyecto = p_proyecto
    and p.numero = p_promesa;

  if coalesce(v_auto, 0) <> 1 then
    return;
  end if;
  if v_inicio is not null and v_inicio > p_fecha then
    return;
  end if;

  for v_cuota in
    select fecha, tipo_cuota, cuota, capital, capital_pagado, interes, interes_pagado, mora_pagado
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and estado <> 2
      and fecha <= p_fecha
    order by fecha, tipo_cuota, cuota
  loop
    v_total := 0;
    v_mora_mes := 0;

    select coalesce(sum(o.monto - o.monto_pagado), 0), coalesce(sum(o.monto), 0)
      into v_otros, v_otros_cuota
    from cartera.t_plan_otros o
    join cartera.t_promesa_otros b
      on b.cuenta = o.cuenta
     and b.empresa = o.empresa
     and b.proyecto = o.proyecto
     and b.promesa = o.promesa
     and b.secuencia = o.secuencia
    where o.cuenta = p_cuenta
      and o.empresa = p_empresa
      and o.proyecto = p_proyecto
      and o.promesa = p_promesa
      and o.fecha = v_cuota.fecha
      and o.tipo_cuota = v_cuota.tipo_cuota
      and o.cuota = v_cuota.cuota
      and b.mora = 1;

    v_pendiente := round(
      (v_cuota.capital - v_cuota.capital_pagado)
      + (v_cuota.interes - v_cuota.interes_pagado)
      + v_otros
    , 2);

    if (coalesce(v_antes, 0) = 1 or v_cuota.fecha >= v_inicio)
       and (v_cuota.tipo_cuota = 2 or (v_cuota.tipo_cuota = 1 and coalesce(v_mora_enganche, 0) = 1))
       and v_pendiente >= coalesce(v_minimo, 0)
    then
      select (apartir_de at time zone 'UTC')::date as apartir_de,
             mora_forma, mora_tasa_interes, mora_fijo, mora_dias_gracia, mora_dias_afectos
        into v_param
      from cartera.t_promesa_parametros
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and mora_condiciones = 1
        and (apartir_de at time zone 'UTC')::date <= v_cuota.fecha
      order by apartir_de desc
      limit 1;

      if found then
        v_fijo := coalesce(v_param.mora_fijo, 0);
        v_tasa := coalesce(v_param.mora_tasa_interes, 0);
        if v_fijo >= 1 then
          v_tasa := v_fijo;
        elsif v_tasa <= 0 then
          v_tasa := 0;
        else
          v_fijo := 0;
        end if;

        if v_tasa > 0 then
          v_cursor := v_cuota.fecha;
          if v_param.mora_forma = 0 then
            v_vueltas := 0;
            while (v_cursor + coalesce(v_param.mora_dias_gracia, 0)) < p_fecha loop
              v_vueltas := v_vueltas + 1;
              if v_vueltas > 2400 then
                raise exception 'No se pudo calcular la mora.';
              end if;
              if v_fijo = 0 then
                v_mora := round(v_pendiente * v_tasa / 100, 2);
                v_mora_mes := round((v_cuota.capital + v_cuota.interes + v_otros_cuota) * v_tasa / 100, 2);
              else
                v_mora := round(v_tasa, 2);
                v_mora_mes := v_mora;
              end if;
              v_total := round(v_total + v_mora, 2);
              if coalesce(v_param.mora_dias_afectos, 0) = 0 then
                v_cursor := cartera.fn_plan_pago_sumar_mes(v_cursor, extract(day from v_param.apartir_de)::integer);
              else
                v_cursor := p_fecha;
              end if;
            end loop;
          elsif v_param.mora_forma = 1 then
            if coalesce(v_param.mora_dias_afectos, 0) = 0 then
              v_dias := p_fecha - (v_cursor + coalesce(v_param.mora_dias_gracia, 0));
            else
              v_corte := cartera.fn_plan_pago_sumar_mes(v_cursor, extract(day from v_param.apartir_de)::integer);
              v_dias_mes := v_corte - (v_cursor + coalesce(v_param.mora_dias_gracia, 0));
              if v_corte > p_fecha then
                v_dias := p_fecha - (v_cursor + coalesce(v_param.mora_dias_gracia, 0));
              else
                v_dias := v_dias_mes;
              end if;
              if v_fijo = 0 then
                v_mora_mes := round(round((v_cuota.capital + v_cuota.interes + v_otros_cuota) * v_tasa / 100, 2) * v_dias_mes, 2);
              else
                v_mora_mes := round(v_tasa * v_dias_mes, 2);
              end if;
            end if;
            if v_fijo = 0 then
              v_total := round(round(v_pendiente * v_tasa / 100, 2) * v_dias, 2);
            else
              v_total := round(v_tasa * v_dias, 2);
            end if;
          end if;

          v_total := round(v_total - v_cuota.mora_pagado, 2);
          if coalesce(v_param.mora_dias_afectos, 0) = 1 and v_mora_mes < (v_cuota.mora_pagado + v_total) then
            v_total := round(v_mora_mes - v_cuota.mora_pagado, 2);
          end if;
        end if;
      end if;
    end if;

    if v_total >= 0 then
      update cartera.t_plan_pago
      set mora = round(mora_pagado + v_total, 2),
          modifico_fecha = now()
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and tipo_cuota = v_cuota.tipo_cuota
        and cuota = v_cuota.cuota
        and fecha = v_cuota.fecha;
    end if;
  end loop;
end;
$function$;

-- Aplica una renegociación ya grabada. Conserva lo cobrado y rearma el tramo abierto.
CREATE OR REPLACE FUNCTION cartera.fn_plan_pago_aplicar_renegociacion(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_apartir timestamp with time zone
) RETURNS numeric
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_row record;
  v_corte date;
  v_cap_eng numeric;
  v_int_eng numeric;
  v_mora_eng numeric;
  v_cap_fin numeric;
  v_int_fin numeric;
  v_mora_fin numeric;
  v_nuevo numeric;
  v_otros numeric;
  v_incluye_eng smallint;
  v_reescribe boolean := false;
  v_eng_monto numeric := 0;
  v_eng_primer numeric := 0;
  v_eng_plazo integer := 0;
  v_fin numeric := 0;
  v_fecha_fin date;
  v_cuota record;
  v_pagada boolean;
  v_abono boolean;
begin
  select *
    into v_row
  from cartera.t_promesa_parametros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and apartir_de = p_apartir;

  if not found then
    raise exception 'No se encontro la renegociacion.';
  end if;
  if coalesce(v_row.financiamiento_forma, 1) <> 1 then
    raise exception 'La forma de calculo no esta disponible.';
  end if;

  v_corte := (v_row.apartir_de at time zone 'UTC')::date;
  v_incluye_eng := coalesce((v_row.saldos->>'incluye_enganche')::smallint, 0);
  v_otros := round(coalesce((v_row.saldos->>'otros')::numeric, 0), 2);

  select
    coalesce(sum(case when tipo_cuota = 1 then greatest(capital - capital_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 1 and fecha <= v_corte then greatest(interes - interes_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 1 and fecha <= v_corte then greatest(mora - mora_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 2 then greatest(capital - capital_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 2 and fecha <= v_corte then greatest(interes - interes_pagado, 0) else 0 end), 0),
    coalesce(sum(case when tipo_cuota = 2 and fecha <= v_corte then greatest(mora - mora_pagado, 0) else 0 end), 0)
  into v_cap_eng, v_int_eng, v_mora_eng, v_cap_fin, v_int_fin, v_mora_fin
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa;

  v_nuevo := round(
    case when v_incluye_eng = 1 then round(v_cap_eng + v_int_eng + v_mora_eng, 2) else 0 end
    + case when coalesce(v_row.incluye_capital, 0) = 1 then round(v_cap_fin, 2) else 0 end
    + case when coalesce(v_row.incluye_interes, 0) = 1 then round(v_int_fin, 2) else 0 end
    + case when coalesce(v_row.incluye_mora, 0) = 1 then round(v_mora_fin, 2) else 0 end
    + v_otros
  , 2);

  if v_incluye_eng = 1 and round(v_cap_eng + v_int_eng + v_mora_eng, 2) > 0 then
    v_reescribe := true;
    v_eng_monto := round(coalesce(v_row.enganche_monto, 0), 2);
    v_eng_primer := round(coalesce(v_row.enganche_primer, 0), 2);
    v_eng_plazo := coalesce(v_row.enganche_plazo, 0);
    if v_eng_monto > v_nuevo then
      raise exception 'El monto de enganche no puede ser mayor al nuevo saldo.';
    end if;
  end if;

  v_fin := round(v_nuevo - case when v_reescribe then v_eng_monto else 0 end, 2);

  for v_cuota in
    select fecha, tipo_cuota, cuota, capital, capital_pagado, interes, interes_pagado, mora, mora_pagado
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
    order by fecha, tipo_cuota, cuota
  loop
    if v_cuota.tipo_cuota = 1 and not v_reescribe then
      continue;
    end if;
    if v_cuota.tipo_cuota = 3 then
      continue;
    end if;

    v_pagada := v_cuota.capital_pagado >= v_cuota.capital
            and v_cuota.interes_pagado >= v_cuota.interes
            and v_cuota.mora_pagado >= v_cuota.mora;
    v_abono := v_cuota.capital_pagado > 0
            or v_cuota.interes_pagado > 0
            or v_cuota.mora_pagado > 0
            or exists (
              select 1
              from cartera.t_plan_otros o
              where o.cuenta = p_cuenta
                and o.empresa = p_empresa
                and o.proyecto = p_proyecto
                and o.promesa = p_promesa
                and o.tipo_cuota = v_cuota.tipo_cuota
                and o.cuota = v_cuota.cuota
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
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and fecha = v_cuota.fecha
        and tipo_cuota = v_cuota.tipo_cuota
        and cuota = v_cuota.cuota;
    else
      delete from cartera.t_plan_otros
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and tipo_cuota = v_cuota.tipo_cuota
        and cuota = v_cuota.cuota
        and monto_pagado = 0;

      delete from cartera.t_plan_pago
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and fecha = v_cuota.fecha
        and tipo_cuota = v_cuota.tipo_cuota
        and cuota = v_cuota.cuota;
    end if;
  end loop;

  if v_reescribe and v_eng_monto > 0 then
    perform cartera.fn_plan_pago_insertar_enganche(
      p_cuenta, p_empresa, p_proyecto, p_promesa,
      v_eng_monto, v_eng_primer, v_eng_plazo, v_corte, 0::smallint
    );
  end if;

  if v_fin > 0 then
    v_fecha_fin := v_row.financiamiento_fecha_primera_cuota;
    if v_fecha_fin is null or v_fecha_fin = date '1900-01-01' then
      v_fecha_fin := v_corte;
    end if;
    perform cartera.fn_plan_pago_insertar_financiamiento(
      p_cuenta, p_empresa, p_proyecto, p_promesa,
      v_fin, v_row.financiamiento_plazo, v_row.financiamiento_tasa_interes, v_fecha_fin, 0::smallint
    );
  end if;

  perform cartera.fn_plan_pago_generar_otros(p_cuenta, p_empresa, p_proyecto, p_promesa, v_row.enganche_monto);
  return v_fin;
end;
$function$;

CREATE OR REPLACE FUNCTION cartera.fn_plan_pago_aplicar_recibo(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_serie character varying,
  p_recibo bigint,
  p_fecha date,
  p_monto numeric,
  p_mora numeric,
  p_tasa numeric
) RETURNS void
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_auto smallint;
  v_inicio date;
  v_monto numeric;
  v_mora_manual numeric;
  v_cuota record;
  v_otro record;
  v_mora numeric;
  v_otros numeric;
  v_otros_saldo numeric;
  v_interes numeric;
  v_capital numeric;
  v_otro_monto numeric;
  v_otros_cubiertos boolean;
  v_toma numeric;
begin
  select mora_automatica, inicio_calculo_mora
    into v_auto, v_inicio
  from cartera.t_proyecto
  where cuenta = p_cuenta
    and empresa = p_empresa
    and codigo = p_proyecto;

  v_monto := round(coalesce(p_monto, 0) * coalesce(p_tasa, 1), 2);
  v_mora_manual := round(coalesce(p_mora, 0) * coalesce(p_tasa, 1), 2);
  if v_mora_manual < 0 then
    v_mora_manual := 0;
  end if;
  if v_mora_manual > v_monto then
    v_mora_manual := v_monto;
  end if;

  if coalesce(v_auto, 0) = 1 and p_fecha >= coalesce(v_inicio, date '1900-01-01') then
    perform cartera.fn_plan_pago_calcular_mora(p_cuenta, p_empresa, p_proyecto, p_promesa, p_fecha);
    v_mora_manual := 0;
  else
    v_monto := round(v_monto - v_mora_manual, 2);
  end if;

  delete from cartera.t_detalle_recibo_caja
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and serie_recibo = p_serie
    and recibo = p_recibo;

  delete from cartera.t_detalle_recibo_otros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and serie_recibo = p_serie
    and recibo = p_recibo;

  for v_cuota in
    select fecha, tipo_cuota, cuota, capital, capital_pagado, interes, interes_pagado, mora, mora_pagado
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and estado <> 2
    order by tipo_cuota, fecha, cuota
  loop
    if v_monto <= 0 and v_mora_manual <= 0 then
      exit;
    end if;

    v_mora := 0;
    v_otros := 0;
    v_interes := 0;
    v_capital := 0;

    if coalesce(v_auto, 0) = 1 and p_fecha >= coalesce(v_inicio, date '1900-01-01') then
      v_toma := round(v_cuota.mora - v_cuota.mora_pagado, 2);
      if v_toma < 0 then
        v_toma := 0;
      end if;
      if v_monto > v_toma then
        v_mora := v_toma;
        v_monto := round(v_monto - v_mora, 2);
      else
        v_mora := v_monto;
        v_monto := 0;
      end if;
    else
      v_mora := v_mora_manual;
      v_mora_manual := 0;
    end if;

    select coalesce(sum(monto - monto_pagado), 0)
      into v_otros_saldo
    from cartera.t_plan_otros
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and fecha = v_cuota.fecha
      and tipo_cuota = v_cuota.tipo_cuota
      and cuota = v_cuota.cuota;

    v_otros_saldo := round(v_otros_saldo, 2);
    if v_monto >= v_otros_saldo then
      v_otros := v_otros_saldo;
      v_monto := round(v_monto - v_otros, 2);
    else
      v_otros := v_monto;
      v_monto := 0;
    end if;

    v_toma := round(v_cuota.interes - v_cuota.interes_pagado, 2);
    if v_toma < 0 then
      v_toma := 0;
    end if;
    if v_monto > v_toma then
      v_interes := v_toma;
      v_monto := round(v_monto - v_interes, 2);
    else
      v_interes := v_monto;
      v_monto := 0;
    end if;

    v_toma := round(v_cuota.capital - v_cuota.capital_pagado, 2);
    if v_toma < 0 then
      v_toma := 0;
    end if;
    if v_monto > v_toma then
      v_capital := v_toma;
      v_monto := round(v_monto - v_capital, 2);
    else
      v_capital := v_monto;
      v_monto := 0;
    end if;

    if round(v_mora + v_otros + v_interes + v_capital, 2) <= 0 then
      if round(v_cuota.capital - v_cuota.capital_pagado, 2) <= 0
         and round(v_cuota.interes - v_cuota.interes_pagado, 2) <= 0
         and round(v_cuota.mora - v_cuota.mora_pagado, 2) <= 0
         and v_otros_saldo <= 0
      then
        update cartera.t_plan_pago
        set estado = 2, modifico_fecha = now()
        where cuenta = p_cuenta
          and empresa = p_empresa
          and proyecto = p_proyecto
          and promesa = p_promesa
          and tipo_cuota = v_cuota.tipo_cuota
          and cuota = v_cuota.cuota
          and fecha = v_cuota.fecha;
      end if;
      continue;
    end if;

    insert into cartera.t_detalle_recibo_caja (
      cuenta, empresa, proyecto, serie_recibo, recibo, fecha_cuota, tipo_cuota, cuota,
      capital, intereses, mora, otros
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_serie, p_recibo, v_cuota.fecha, v_cuota.tipo_cuota, v_cuota.cuota,
      v_capital, v_interes, v_mora, 0
    );

    if v_otros > 0 then
      for v_otro in
        select secuencia, fecha, tipo_cuota, cuota, monto, monto_pagado
        from cartera.t_plan_otros
        where cuenta = p_cuenta
          and empresa = p_empresa
          and proyecto = p_proyecto
          and promesa = p_promesa
          and fecha = v_cuota.fecha
          and tipo_cuota = v_cuota.tipo_cuota
          and cuota = v_cuota.cuota
          and monto > monto_pagado
        order by secuencia
      loop
        if v_otros <= 0 then
          exit;
        end if;
        v_toma := round(v_otro.monto - v_otro.monto_pagado, 2);
        if v_otros >= v_toma then
          v_otro_monto := v_toma;
          v_otros := round(v_otros - v_otro_monto, 2);
        else
          v_otro_monto := v_otros;
          v_otros := 0;
        end if;

        insert into cartera.t_detalle_recibo_otros (
          cuenta, empresa, proyecto, serie_recibo, recibo, fecha_cuota, tipo_cuota, cuota, secuencia, monto
        ) values (
          p_cuenta, p_empresa, p_proyecto, p_serie, p_recibo, v_otro.fecha, v_otro.tipo_cuota, v_otro.cuota,
          v_otro.secuencia, v_otro_monto
        );

        update cartera.t_plan_otros
        set monto_pagado = round(monto_pagado + v_otro_monto, 2)
        where cuenta = p_cuenta
          and empresa = p_empresa
          and proyecto = p_proyecto
          and promesa = p_promesa
          and fecha = v_otro.fecha
          and tipo_cuota = v_otro.tipo_cuota
          and cuota = v_otro.cuota
          and secuencia = v_otro.secuencia;
      end loop;
    end if;

    select coalesce(round(sum(monto - monto_pagado), 2), 0)
      into v_otros_saldo
    from cartera.t_plan_otros
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and fecha = v_cuota.fecha
      and tipo_cuota = v_cuota.tipo_cuota
      and cuota = v_cuota.cuota;

    v_otros_cubiertos := v_otros_saldo <= 0;

    if coalesce(v_auto, 0) = 1 and p_fecha >= coalesce(v_inicio, date '1900-01-01') then
      update cartera.t_plan_pago
      set capital_pagado = round(capital_pagado + v_capital, 2),
          interes_pagado = round(interes_pagado + v_interes, 2),
          mora_pagado = round(mora_pagado + v_mora, 2),
          estado = case
            when round(capital_pagado + v_capital, 2) >= capital
             and round(interes_pagado + v_interes, 2) >= interes
             and round(mora_pagado + v_mora, 2) >= mora
             and v_otros_cubiertos
            then 2 else estado end,
          modifico_fecha = now()
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and fecha = v_cuota.fecha
        and tipo_cuota = v_cuota.tipo_cuota
        and cuota = v_cuota.cuota;
    else
      update cartera.t_plan_pago
      set capital_pagado = round(capital_pagado + v_capital, 2),
          interes_pagado = round(interes_pagado + v_interes, 2),
          mora = round(mora + v_mora, 2),
          mora_pagado = round(mora_pagado + v_mora, 2),
          estado = case
            when round(capital_pagado + v_capital, 2) >= capital
             and round(interes_pagado + v_interes, 2) >= interes
             and v_otros_cubiertos
            then 2 else estado end,
          modifico_fecha = now()
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and fecha = v_cuota.fecha
        and tipo_cuota = v_cuota.tipo_cuota
        and cuota = v_cuota.cuota;
    end if;
  end loop;
end;
$function$;

-- Reconstruye el financiamiento después de un abono a capital.
-- Conserva el enganche y las cuotas de financiamiento con capital, interés
-- y mora cubiertos, incluida la tipo 3.
-- p_efecto = 1: conserva la cuota vigente y reduce el plazo.
-- p_efecto = 2: conserva el plazo restante y recalcula el valor de la cuota.
DROP FUNCTION IF EXISTS cartera.fn_plan_pago_reconstruir_abono(character varying, integer, integer, bigint);
DROP FUNCTION IF EXISTS cartera.fn_plan_pago_reconstruir_abono(character varying, integer, integer, bigint, date);

CREATE OR REPLACE FUNCTION cartera.fn_plan_pago_reconstruir_abono(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_fecha date,
  p_efecto smallint DEFAULT 1
) RETURNS void
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_tasa numeric;
  v_cuota numeric;
  v_fin_monto numeric;
  v_fin_plazo integer;
  v_valor numeric;
  v_subsidio numeric;
  v_capital_base numeric;
  v_fecha date;
  v_fecha_promesa date;
  v_dia integer;
  v_pagado numeric := 0;
  v_no_cuota integer := 0;
  v_f_cuota date;
  v_cap_pagado numeric := 0;
  v_int_pagado numeric := 0;
  v_saldo numeric;
  v_interes numeric;
  v_capital numeric;
  v_row record;
  v_enganche numeric;
  v_vueltas integer := 0;
  v_forma smallint;
  v_capital_nuevo numeric;
  v_interes_calc numeric;
  v_capital_cuota numeric;
  v_mora_pagado numeric := 0;
  v_otros_pagados jsonb := '[]'::jsonb;
  v_item jsonb;
  v_secuencia integer;
  v_resta numeric;
  v_toma numeric;
  v_tipo_abierto smallint;
  v_cuota_abierta integer;
  v_fecha_destino date;
  v_efecto smallint;
  v_plazo_restante integer := 0;
  v_cuota_plan numeric := 0;
  v_prev_fecha date;
  v_prev_cuota integer;
  v_prev_recibo_fecha date;
  v_prev_secuencia timestamptz;
  v_fila_fecha date;
  v_fila_cuota integer;
  v_fila_capital numeric;
  v_fila_interes numeric;
  v_fila_pagado numeric;
  v_pago_despues numeric;
  v_doblado numeric;
  v_abono_actual numeric;
  v_capital_despues numeric;
  v_saldo_armado numeric;
  v_interes_prog numeric;
  v_cuota_inicial integer;
  v_fila_renegociada smallint;
  v_reneg_apartir timestamptz;
begin
  v_efecto := coalesce(p_efecto, 1);
  if v_efecto not in (1, 2) then
    v_efecto := 1;
  end if;
  select valor_lote, subsidio, fecha, monto_enganche,
         interes_anual, monto_financiamiento, plazo_financiamiento, fecha_financiamiento,
         forma_financiamiento
    into v_valor, v_subsidio, v_fecha_promesa, v_enganche,
         v_tasa, v_fin_monto, v_fin_plazo, v_fecha, v_forma
  from cartera.t_promesa
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa;

  if not found then
    raise exception 'Promesa no encontrada.';
  end if;

  select financiamiento_tasa_interes, financiamiento_monto, financiamiento_plazo,
         financiamiento_fecha_primera_cuota, enganche_monto, financiamiento_forma
    into v_tasa, v_fin_monto, v_fin_plazo, v_fecha, v_enganche, v_forma
  from cartera.t_promesa_parametros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and (apartir_de at time zone 'UTC')::date <= coalesce(p_fecha, current_date)
  order by apartir_de desc
  limit 1;

  if not found then
    select interes_anual, monto_financiamiento, plazo_financiamiento,
           fecha_financiamiento, monto_enganche, forma_financiamiento
      into v_tasa, v_fin_monto, v_fin_plazo, v_fecha, v_enganche, v_forma
    from cartera.t_promesa
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and numero = p_promesa;
  end if;

  if coalesce(v_forma, 1) <> 1 then
    raise exception 'La forma de calculo no esta disponible.';
  end if;

  v_tasa := coalesce(v_tasa, 0);
  v_fin_monto := round(coalesce(v_fin_monto, 0), 2);
  v_fin_plazo := coalesce(v_fin_plazo, 0);
  if v_tasa > 0 and v_fin_plazo > 0 then
    v_cuota := round((v_fin_monto * v_tasa / 1200)
      / (1 - (1 / power(1 + v_tasa / 1200, v_fin_plazo))), 2);
  elsif v_fin_plazo > 0 then
    v_cuota := round(v_fin_monto / v_fin_plazo, 2);
  else
    v_cuota := round(coalesce(v_valor, 0) - coalesce(v_subsidio, 0), 2);
  end if;

  v_capital_base := round(coalesce(v_valor, 0) - coalesce(v_subsidio, 0), 2);
  if v_fecha is null or v_fecha = date '1900-01-01' then
    v_fecha := v_fecha_promesa;
  end if;
  v_dia := extract(day from v_fecha)::integer;

  v_pagado := 0;
  v_no_cuota := 0;
  v_cap_pagado := 0;
  v_int_pagado := 0;

  for v_row in
    select fecha, tipo_cuota, cuota, capital, capital_pagado, interes, interes_pagado, mora, mora_pagado
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
    order by fecha, tipo_cuota, cuota
  loop
    v_pagado := round(v_pagado + coalesce(v_row.capital_pagado, 0), 2);
    if v_row.tipo_cuota = 2
       and (
         round(coalesce(v_row.capital_pagado, 0), 2) < round(coalesce(v_row.capital, 0), 2)
         or round(coalesce(v_row.interes_pagado, 0), 2) < round(coalesce(v_row.interes, 0), 2)
         or round(coalesce(v_row.mora_pagado, 0), 2) < round(coalesce(v_row.mora, 0), 2)
       ) then
      v_plazo_restante := v_plazo_restante + 1;
      v_mora_pagado := round(v_mora_pagado + coalesce(v_row.mora_pagado, 0), 2);
      if v_no_cuota = 0 then
        v_no_cuota := v_row.cuota;
        v_f_cuota := v_row.fecha;
        v_cap_pagado := round(coalesce(v_row.capital_pagado, 0), 2);
        v_int_pagado := round(coalesce(v_row.interes_pagado, 0), 2);
      end if;
    end if;
  end loop;

  -- La cuota vigente no sale de la ultima cuota abierta: ahi el capital
  -- es el saldo residual. Tampoco se resta el capital pagado actual:
  -- un pago posterior no queda guardado dentro de capital.
  select coalesce(max(round(coalesce(p.capital, 0) + coalesce(p.interes, 0), 2)), 0)
    into v_cuota_plan
  from cartera.t_plan_pago p
  where p.cuenta = p_cuenta
    and p.empresa = p_empresa
    and p.proyecto = p_proyecto
    and p.promesa = p_promesa
    and p.tipo_cuota = 2
    and round(coalesce(p.capital_pagado, 0), 2) = 0
    and (
      round(coalesce(p.capital_pagado, 0), 2) < round(coalesce(p.capital, 0), 2)
      or round(coalesce(p.interes_pagado, 0), 2) < round(coalesce(p.interes, 0), 2)
      or round(coalesce(p.mora_pagado, 0), 2) < round(coalesce(p.mora, 0), 2)
    )
    and exists (
      select 1
      from cartera.t_plan_pago n
      where n.cuenta = p.cuenta
        and n.empresa = p.empresa
        and n.proyecto = p.proyecto
        and n.promesa = p.promesa
        and n.tipo_cuota = 2
        and (n.fecha, n.cuota) > (p.fecha, p.cuota)
        and (
          round(coalesce(n.capital_pagado, 0), 2) < round(coalesce(n.capital, 0), 2)
          or round(coalesce(n.interes_pagado, 0), 2) < round(coalesce(n.interes, 0), 2)
          or round(coalesce(n.mora_pagado, 0), 2) < round(coalesce(n.mora, 0), 2)
        )
    );

  if v_cuota_plan <= 0 and v_no_cuota > 0 then
    select p.fecha, p.cuota
      into v_prev_fecha, v_prev_cuota
    from cartera.t_plan_pago p
    where p.cuenta = p_cuenta
      and p.empresa = p_empresa
      and p.proyecto = p_proyecto
      and p.promesa = p_promesa
      and p.tipo_cuota = 3
      and (p.fecha, p.cuota) < (
        select c.fecha, c.cuota
        from cartera.t_plan_pago c
        where c.cuenta = p_cuenta
          and c.empresa = p_empresa
          and c.proyecto = p_proyecto
          and c.promesa = p_promesa
          and c.tipo_cuota = 3
          and c.fecha = p_fecha
        order by c.cuota desc
        limit 1
      )
    order by p.fecha desc, p.cuota desc
    limit 1;

    if v_prev_fecha is not null then
      select r.fecha, r.secuencia
        into v_prev_recibo_fecha, v_prev_secuencia
      from cartera.t_recibo_caja r
      join cartera.t_detalle_recibo_caja d
        on d.cuenta = r.cuenta
       and d.empresa = r.empresa
       and d.proyecto = r.proyecto
       and d.serie_recibo = r.serie
       and d.recibo = r.numero
      where r.cuenta = p_cuenta
        and r.empresa = p_empresa
        and r.proyecto = p_proyecto
        and r.promesa = p_promesa
        and r.estado <> 99
        and coalesce(r.tipo_ingreso, 0) = 0
        and coalesce(r.abono_capital, 0) in (1, 2)
        and d.tipo_cuota = 3
        and d.fecha_cuota = v_prev_fecha
        and d.cuota = v_prev_cuota
      order by r.fecha desc, r.secuencia desc
      limit 1;
    end if;

    -- El interes guardado en la primera cuota reconstruida puede haber
    -- subido hasta lo ya pagado. La cuota vigente usa el interes calculado.
    if v_prev_recibo_fecha is not null then
      select coalesce(sum(d.capital), 0)
        into v_capital_despues
      from cartera.t_recibo_caja r
      join cartera.t_detalle_recibo_caja d
        on d.cuenta = r.cuenta
       and d.empresa = r.empresa
       and d.proyecto = r.proyecto
       and d.serie_recibo = r.serie
       and d.recibo = r.numero
      where r.cuenta = p_cuenta
        and r.empresa = p_empresa
        and r.proyecto = p_proyecto
        and r.promesa = p_promesa
        and r.estado <> 99
        and coalesce(r.tipo_ingreso, 0) = 0
        and coalesce(r.abono_capital, 0) = 0
        and d.tipo_cuota = 2
        and (
          r.fecha > v_prev_recibo_fecha
          or (r.fecha = v_prev_recibo_fecha and r.secuencia > v_prev_secuencia)
        );

      select coalesce(c.capital_pagado, 0)
        into v_abono_actual
      from cartera.t_plan_pago c
      where c.cuenta = p_cuenta
        and c.empresa = p_empresa
        and c.proyecto = p_proyecto
        and c.promesa = p_promesa
        and c.tipo_cuota = 3
        and c.fecha = p_fecha
      order by c.cuota desc
      limit 1;

      v_saldo_armado := round(
        v_capital_base - (v_pagado - coalesce(v_capital_despues, 0) - coalesce(v_abono_actual, 0)),
        2
      );
      v_interes_prog := case
        when v_tasa > 0 then round(v_saldo_armado * v_tasa / 1200, 2)
        else 0
      end;

      select min(p.cuota)
        into v_cuota_inicial
      from cartera.t_plan_pago p
      where p.cuenta = p_cuenta
        and p.empresa = p_empresa
        and p.proyecto = p_proyecto
        and p.promesa = p_promesa
        and p.tipo_cuota = 2
        and (
          round(coalesce(p.capital_pagado, 0), 2) < round(coalesce(p.capital, 0), 2)
          or round(coalesce(p.interes_pagado, 0), 2) < round(coalesce(p.interes, 0), 2)
          or round(coalesce(p.mora_pagado, 0), 2) < round(coalesce(p.mora, 0), 2)
          or exists (
            select 1
            from cartera.t_recibo_caja r
            join cartera.t_detalle_recibo_caja d
              on d.cuenta = r.cuenta
             and d.empresa = r.empresa
             and d.proyecto = r.proyecto
             and d.serie_recibo = r.serie
             and d.recibo = r.numero
            where r.cuenta = p.cuenta
              and r.empresa = p.empresa
              and r.proyecto = p.proyecto
              and r.promesa = p.promesa
              and r.estado <> 99
              and coalesce(r.tipo_ingreso, 0) = 0
              and coalesce(r.abono_capital, 0) = 0
              and d.tipo_cuota = 2
              and d.cuota = p.cuota
              and d.fecha_cuota = p.fecha
              and round(coalesce(d.capital, 0) + coalesce(d.intereses, 0), 2) > 0
              and (
                r.fecha > v_prev_recibo_fecha
                or (r.fecha = v_prev_recibo_fecha and r.secuencia > v_prev_secuencia)
              )
          )
        );
    end if;

    -- La fila cerrada por una renegociacion queda con el monto ya cobrado,
    -- y una cuota pagada antes conserva el valor anterior. La cuota anterior
    -- solo sirve si no fue cerrada asi y, cuando ya hubo renegociacion,
    -- un recibo con fecha de esa version o posterior cobro capital en esa cuota.
    -- El armado aplica la renegociacion antes de los recibos de esa fecha.
    -- La secuencia del recibo es la hora en que se grabo, no el orden del plan.
    select max(pp.apartir_de)
      into v_reneg_apartir
    from cartera.t_promesa_parametros pp
    where pp.cuenta = p_cuenta
      and pp.empresa = p_empresa
      and pp.proyecto = p_proyecto
      and pp.promesa = p_promesa
      and coalesce(pp.inicial, 0) = 0
      and (pp.apartir_de at time zone 'UTC')::date <= coalesce(p_fecha, current_date);

    select p.fecha, p.cuota, p.capital, p.interes, p.capital_pagado, p.renegociada
      into v_fila_fecha, v_fila_cuota, v_fila_capital, v_fila_interes, v_fila_pagado, v_fila_renegociada
    from cartera.t_plan_pago p
    where p.cuenta = p_cuenta
      and p.empresa = p_empresa
      and p.proyecto = p_proyecto
      and p.promesa = p_promesa
      and p.tipo_cuota = 2
      and (p.fecha, p.cuota) < (v_f_cuota, v_no_cuota)
    order by p.fecha desc, p.cuota desc
    limit 1;

    if found
       and coalesce(v_fila_renegociada, 0) = 0
       and (
         v_reneg_apartir is null
         or exists (
           select 1
           from cartera.t_recibo_caja r
           join cartera.t_detalle_recibo_caja d
             on d.cuenta = r.cuenta
            and d.empresa = r.empresa
            and d.proyecto = r.proyecto
            and d.serie_recibo = r.serie
            and d.recibo = r.numero
           where r.cuenta = p_cuenta
             and r.empresa = p_empresa
             and r.proyecto = p_proyecto
             and r.promesa = p_promesa
             and r.estado <> 99
             and coalesce(r.tipo_ingreso, 0) = 0
             and coalesce(r.abono_capital, 0) = 0
             and d.tipo_cuota = 2
             and d.cuota = v_fila_cuota
             and d.fecha_cuota = v_fila_fecha
             and round(coalesce(d.capital, 0), 2) > 0
             and r.fecha >= (v_reneg_apartir at time zone 'UTC')::date
         )
       )
       and (
         v_prev_fecha is null
         or (
           v_prev_recibo_fecha is not null
           and exists (
             select 1
             from cartera.t_recibo_caja r
             join cartera.t_detalle_recibo_caja d
               on d.cuenta = r.cuenta
              and d.empresa = r.empresa
              and d.proyecto = r.proyecto
              and d.serie_recibo = r.serie
              and d.recibo = r.numero
             where r.cuenta = p_cuenta
               and r.empresa = p_empresa
               and r.proyecto = p_proyecto
               and r.promesa = p_promesa
               and r.estado <> 99
               and coalesce(r.tipo_ingreso, 0) = 0
               and coalesce(r.abono_capital, 0) = 0
               and d.tipo_cuota = 2
               and d.cuota = v_fila_cuota
               and d.fecha_cuota = v_fila_fecha
               and round(coalesce(d.capital, 0), 2) > 0
               and (
                 r.fecha > v_prev_recibo_fecha
                 or (r.fecha = v_prev_recibo_fecha and r.secuencia > v_prev_secuencia)
               )
           )
         )
       ) then
      v_pago_despues := 0;
      if v_prev_recibo_fecha is not null then
        select coalesce(sum(d.capital), 0)
          into v_pago_despues
        from cartera.t_recibo_caja r
        join cartera.t_detalle_recibo_caja d
          on d.cuenta = r.cuenta
         and d.empresa = r.empresa
         and d.proyecto = r.proyecto
         and d.serie_recibo = r.serie
         and d.recibo = r.numero
        where r.cuenta = p_cuenta
          and r.empresa = p_empresa
          and r.proyecto = p_proyecto
          and r.promesa = p_promesa
          and r.estado <> 99
          and coalesce(r.tipo_ingreso, 0) = 0
          and coalesce(r.abono_capital, 0) = 0
          and d.tipo_cuota = 2
          and d.cuota = v_fila_cuota
          and d.fecha_cuota = v_fila_fecha
          and (
            r.fecha > v_prev_recibo_fecha
            or (r.fecha = v_prev_recibo_fecha and r.secuencia > v_prev_secuencia)
          );
      end if;
      v_doblado := round(coalesce(v_fila_pagado, 0) - coalesce(v_pago_despues, 0), 2);
      if v_prev_fecha is null or v_doblado < 0 then
        v_doblado := 0;
      end if;
      if v_prev_recibo_fecha is not null and v_fila_cuota = v_cuota_inicial then
        v_fila_interes := v_interes_prog;
      end if;
      v_cuota_plan := round((coalesce(v_fila_capital, 0) - v_doblado) + coalesce(v_fila_interes, 0), 2);
    else
      select p.fecha, p.cuota, p.capital, p.interes, p.capital_pagado
        into v_fila_fecha, v_fila_cuota, v_fila_capital, v_fila_interes, v_fila_pagado
      from cartera.t_plan_pago p
      where p.cuenta = p_cuenta
        and p.empresa = p_empresa
        and p.proyecto = p_proyecto
        and p.promesa = p_promesa
        and p.tipo_cuota = 2
        and p.cuota = v_no_cuota
        and p.fecha = v_f_cuota;

      v_pago_despues := 0;
      if v_prev_recibo_fecha is not null then
        select coalesce(sum(d.capital), 0)
          into v_pago_despues
        from cartera.t_recibo_caja r
        join cartera.t_detalle_recibo_caja d
          on d.cuenta = r.cuenta
         and d.empresa = r.empresa
         and d.proyecto = r.proyecto
         and d.serie_recibo = r.serie
         and d.recibo = r.numero
        where r.cuenta = p_cuenta
          and r.empresa = p_empresa
          and r.proyecto = p_proyecto
          and r.promesa = p_promesa
          and r.estado <> 99
          and coalesce(r.tipo_ingreso, 0) = 0
          and coalesce(r.abono_capital, 0) = 0
          and d.tipo_cuota = 2
          and d.cuota = v_fila_cuota
          and d.fecha_cuota = v_fila_fecha
          and (
            r.fecha > v_prev_recibo_fecha
            or (r.fecha = v_prev_recibo_fecha and r.secuencia > v_prev_secuencia)
          );
      end if;
      v_doblado := round(coalesce(v_fila_pagado, 0) - coalesce(v_pago_despues, 0), 2);
      if v_prev_recibo_fecha is null or v_doblado < 0 then
        v_doblado := 0;
      end if;
      if v_prev_recibo_fecha is not null and v_fila_cuota = v_cuota_inicial then
        v_fila_interes := v_interes_prog;
      end if;
      v_cuota_plan := round((coalesce(v_fila_capital, 0) - v_doblado) + coalesce(v_fila_interes, 0), 2);
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'secuencia', s.secuencia,
           'monto_pagado', s.monto_pagado
         ) order by s.secuencia), '[]'::jsonb)
    into v_otros_pagados
  from (
    select o.secuencia, round(sum(o.monto_pagado), 2) as monto_pagado
    from cartera.t_plan_otros o
    join cartera.t_plan_pago p
      on p.cuenta = o.cuenta
     and p.empresa = o.empresa
     and p.proyecto = o.proyecto
     and p.promesa = o.promesa
     and p.tipo_cuota = o.tipo_cuota
     and p.cuota = o.cuota
    where o.cuenta = p_cuenta
      and o.empresa = p_empresa
      and o.proyecto = p_proyecto
      and o.promesa = p_promesa
      and p.tipo_cuota = 2
      and (
        round(coalesce(p.capital_pagado, 0), 2) < round(coalesce(p.capital, 0), 2)
        or round(coalesce(p.interes_pagado, 0), 2) < round(coalesce(p.interes, 0), 2)
        or round(coalesce(p.mora_pagado, 0), 2) < round(coalesce(p.mora, 0), 2)
      )
      and o.monto_pagado > 0
    group by o.secuencia
  ) s;

  delete from cartera.t_plan_otros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and tipo_cuota = 2
    and exists (
      select 1
      from cartera.t_plan_pago p
      where p.cuenta = t_plan_otros.cuenta
        and p.empresa = t_plan_otros.empresa
        and p.proyecto = t_plan_otros.proyecto
        and p.promesa = t_plan_otros.promesa
        and p.tipo_cuota = t_plan_otros.tipo_cuota
        and p.cuota = t_plan_otros.cuota
        and (
          round(coalesce(p.capital_pagado, 0), 2) < round(coalesce(p.capital, 0), 2)
          or round(coalesce(p.interes_pagado, 0), 2) < round(coalesce(p.interes, 0), 2)
          or round(coalesce(p.mora_pagado, 0), 2) < round(coalesce(p.mora, 0), 2)
        )
    );

  delete from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and tipo_cuota = 2
    and (
      round(coalesce(capital_pagado, 0), 2) < round(coalesce(capital, 0), 2)
      or round(coalesce(interes_pagado, 0), 2) < round(coalesce(interes, 0), 2)
      or round(coalesce(mora_pagado, 0), 2) < round(coalesce(mora, 0), 2)
    );

  v_saldo := round(v_capital_base - v_pagado, 2);
  if v_efecto <> 2 and v_cuota_plan > 0 then
    v_cuota := v_cuota_plan;
  end if;
  if v_efecto = 2 and v_saldo > 0 then
    if v_plazo_restante < 1 then
      v_plazo_restante := 1;
    end if;
    if v_tasa > 0 then
      v_cuota := round((v_saldo * v_tasa / 1200)
        / (1 - (1 / power(1 + v_tasa / 1200, v_plazo_restante))), 2);
    else
      v_cuota := round(v_saldo / v_plazo_restante, 2);
    end if;
  end if;
  if v_no_cuota > 0 then
    v_fecha := v_f_cuota;
  else
    select coalesce(max(cuota), 0) + 1, max(fecha)
      into v_no_cuota, v_f_cuota
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and tipo_cuota = 2;

    if v_f_cuota is not null then
      v_fecha := cartera.fn_plan_pago_sumar_mes(v_f_cuota, v_dia);
    end if;
  end if;

  if v_saldo > 0 then
    while v_saldo > 0 loop
      v_vueltas := v_vueltas + 1;
      if v_vueltas > 600 then
        raise exception 'No se pudo reconstruir el plan despues del abono a capital.';
      end if;
      v_interes_calc := case when v_tasa > 0 then round(v_saldo * v_tasa / 1200, 2) else 0 end;
      v_interes := v_interes_calc;
      if v_int_pagado > v_interes then
        v_interes := v_int_pagado;
      end if;
      v_capital_cuota := round(v_cuota - v_interes_calc, 2);
      if v_efecto = 2 then
        -- Conserva el plazo aunque la cuota redondeada no alcance a bajar capital.
        if v_vueltas >= v_plazo_restante or v_capital_cuota > v_saldo then
          v_capital_nuevo := v_saldo;
        elsif v_capital_cuota <= 0 then
          v_capital_nuevo := 0;
        else
          v_capital_nuevo := v_capital_cuota;
        end if;
      elsif v_capital_cuota <= 0 or v_capital_cuota > v_saldo then
        v_capital_nuevo := v_saldo;
      else
        v_capital_nuevo := v_capital_cuota;
      end if;
      v_capital := round(v_capital_nuevo + v_cap_pagado, 2);
      v_saldo := round(v_saldo - v_capital_nuevo, 2);

      insert into cartera.t_plan_pago (
        cuenta, empresa, proyecto, promesa, fecha, tipo_cuota, cuota,
        capital, capital_pagado, interes, interes_pagado, mora, mora_pagado,
        otros, estado, renegociada, modifico_fecha
      ) values (
        p_cuenta, p_empresa, p_proyecto, p_promesa, v_fecha, 2, v_no_cuota,
        v_capital, v_cap_pagado, v_interes, v_int_pagado, 0, 0,
        0, 3, 0, now()
      );

      v_cap_pagado := 0;
      v_int_pagado := 0;
      v_no_cuota := v_no_cuota + 1;
      v_fecha := cartera.fn_plan_pago_sumar_mes(v_fecha, v_dia);
    end loop;
  elsif round(v_cap_pagado + v_int_pagado + v_mora_pagado, 2) > 0
     or exists (
       select 1
       from jsonb_array_elements(v_otros_pagados)
     ) then
    insert into cartera.t_plan_pago (
      cuenta, empresa, proyecto, promesa, fecha, tipo_cuota, cuota,
      capital, capital_pagado, interes, interes_pagado, mora, mora_pagado,
      otros, estado, renegociada, modifico_fecha
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_promesa, v_fecha, 2, v_no_cuota,
      v_cap_pagado, v_cap_pagado, v_int_pagado, v_int_pagado, 0, 0,
      0, 3, 0, now()
    );
  end if;

  perform cartera.fn_plan_pago_generar_otros(
    p_cuenta, p_empresa, p_proyecto, p_promesa, coalesce(v_enganche, 0)
  );

  if v_mora_pagado > 0 then
    select tipo_cuota, cuota
      into v_tipo_abierto, v_cuota_abierta
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and tipo_cuota = 2
      and estado <> 2
    order by fecha, cuota
    limit 1;

    if not found then
      select tipo_cuota, cuota
        into v_tipo_abierto, v_cuota_abierta
      from cartera.t_plan_pago
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and tipo_cuota = 2
      order by fecha desc, cuota desc
      limit 1;
    end if;

    if found then
      update cartera.t_plan_pago
      set mora_pagado = round(coalesce(mora_pagado, 0) + v_mora_pagado, 2),
          mora = greatest(mora, round(coalesce(mora_pagado, 0) + v_mora_pagado, 2)),
          modifico_fecha = now()
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and tipo_cuota = v_tipo_abierto
        and cuota = v_cuota_abierta;
    end if;
  end if;

  for v_item in
    select value
    from jsonb_array_elements(v_otros_pagados)
  loop
    v_secuencia := (v_item->>'secuencia')::integer;
    v_resta := round(coalesce((v_item->>'monto_pagado')::numeric, 0), 2);

    for v_row in
      select o.tipo_cuota, o.cuota, o.monto, o.monto_pagado
      from cartera.t_plan_otros o
      join cartera.t_plan_pago p
        on p.cuenta = o.cuenta
       and p.empresa = o.empresa
       and p.proyecto = o.proyecto
       and p.promesa = o.promesa
       and p.tipo_cuota = o.tipo_cuota
       and p.cuota = o.cuota
      where o.cuenta = p_cuenta
        and o.empresa = p_empresa
        and o.proyecto = p_proyecto
        and o.promesa = p_promesa
        and o.secuencia = v_secuencia
        and p.tipo_cuota = 2
        and p.estado <> 2
      order by p.fecha, p.cuota
    loop
      if v_resta <= 0 then
        exit;
      end if;
      v_toma := round(v_row.monto - v_row.monto_pagado, 2);
      if v_toma < 0 then
        v_toma := 0;
      end if;
      if v_toma > v_resta then
        v_toma := v_resta;
      end if;
      if v_toma > 0 then
        update cartera.t_plan_otros
        set monto_pagado = round(monto_pagado + v_toma, 2)
        where cuenta = p_cuenta
          and empresa = p_empresa
          and proyecto = p_proyecto
          and promesa = p_promesa
          and tipo_cuota = v_row.tipo_cuota
          and cuota = v_row.cuota
          and secuencia = v_secuencia;
        v_resta := round(v_resta - v_toma, 2);
      end if;
    end loop;

    if v_resta > 0 then
      select cuota, fecha
        into v_cuota_abierta, v_fecha_destino
      from cartera.t_plan_pago
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and tipo_cuota = 2
        and estado <> 2
      order by fecha desc, cuota desc
      limit 1;

      if not found then
        select cuota, fecha
          into v_cuota_abierta, v_fecha_destino
        from cartera.t_plan_pago
        where cuenta = p_cuenta
          and empresa = p_empresa
          and proyecto = p_proyecto
          and promesa = p_promesa
          and tipo_cuota = 2
        order by fecha desc, cuota desc
        limit 1;
      end if;

      if found then
        update cartera.t_plan_otros
        set monto = round(greatest(monto, monto_pagado + v_resta), 2),
            monto_pagado = round(monto_pagado + v_resta, 2)
        where cuenta = p_cuenta
          and empresa = p_empresa
          and proyecto = p_proyecto
          and promesa = p_promesa
          and tipo_cuota = 2
          and cuota = v_cuota_abierta
          and secuencia = v_secuencia;

        if not found then
          insert into cartera.t_plan_otros (
            cuenta, empresa, proyecto, promesa, fecha, tipo_cuota, cuota, secuencia, monto, monto_pagado
          ) values (
            p_cuenta, p_empresa, p_proyecto, p_promesa, v_fecha_destino, 2, v_cuota_abierta,
            v_secuencia, v_resta, v_resta
          );
        end if;
      end if;
    end if;
  end loop;

  update cartera.t_plan_pago p
  set estado = 2,
      modifico_fecha = now()
  where p.cuenta = p_cuenta
    and p.empresa = p_empresa
    and p.proyecto = p_proyecto
    and p.promesa = p_promesa
    and p.tipo_cuota = 2
    and p.estado <> 2
    and round(p.capital_pagado, 2) >= round(p.capital, 2)
    and round(p.interes_pagado, 2) >= round(p.interes, 2)
    and round(p.mora_pagado, 2) >= round(p.mora, 2)
    and not exists (
      select 1
      from cartera.t_plan_otros o
      where o.cuenta = p.cuenta
        and o.empresa = p.empresa
        and o.proyecto = p.proyecto
        and o.promesa = p.promesa
        and o.tipo_cuota = p.tipo_cuota
        and o.cuota = p.cuota
        and round(o.monto_pagado, 2) < round(o.monto, 2)
    );
end;
$function$;

-- Aplica un recibo marcado como abono a capital.
-- Primero cubre el capital de enganche pendiente. El resto queda en una
-- cuota tipo 3, con capital y capital_pagado iguales al abono, y reconstruye
-- el financiamiento desde esa fecha.
-- p_efecto = 1 reduce el plazo. p_efecto = 2 reduce el valor de la cuota.
DROP FUNCTION IF EXISTS cartera.fn_plan_pago_aplicar_abono(character varying, integer, integer, bigint, character varying, bigint, date, numeric, numeric);

CREATE OR REPLACE FUNCTION cartera.fn_plan_pago_aplicar_abono(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_serie character varying,
  p_recibo bigint,
  p_fecha date,
  p_monto numeric,
  p_tasa numeric,
  p_efecto smallint DEFAULT 1
) RETURNS void
LANGUAGE plpgsql
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_auto smallint;
  v_inicio date;
  v_monto numeric;
  v_cuota record;
  v_capital numeric;
  v_secuencia integer;
begin
  select mora_automatica, inicio_calculo_mora
    into v_auto, v_inicio
  from cartera.t_proyecto
  where cuenta = p_cuenta
    and empresa = p_empresa
    and codigo = p_proyecto;

  if coalesce(v_auto, 0) = 1 and p_fecha >= coalesce(v_inicio, date '1900-01-01') then
    perform cartera.fn_plan_pago_calcular_mora(p_cuenta, p_empresa, p_proyecto, p_promesa, p_fecha);
  end if;

  v_monto := round(coalesce(p_monto, 0) * coalesce(p_tasa, 1), 2);

  delete from cartera.t_detalle_recibo_caja
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and serie_recibo = p_serie
    and recibo = p_recibo;

  delete from cartera.t_detalle_recibo_otros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and serie_recibo = p_serie
    and recibo = p_recibo;

  for v_cuota in
    select fecha, tipo_cuota, cuota, capital, capital_pagado
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and tipo_cuota = 1
      and estado <> 2
    order by fecha, cuota
  loop
    if v_monto <= 0 then
      exit;
    end if;

    v_capital := round(v_cuota.capital - v_cuota.capital_pagado, 2);
    if v_capital < 0 then
      v_capital := 0;
    end if;
    if v_capital <= v_monto then
      v_capital := round(v_cuota.capital - v_cuota.capital_pagado, 2);
      if v_capital < 0 then
        v_capital := 0;
      end if;
    else
      v_capital := v_monto;
    end if;
    v_monto := round(v_monto - v_capital, 2);

    update cartera.t_plan_pago
    set capital_pagado = round(capital_pagado + v_capital, 2),
        estado = case
          when round(capital_pagado + v_capital, 2) >= capital
           and round(interes_pagado, 2) >= interes
           and round(mora_pagado, 2) >= mora
           and not exists (
             select 1
             from cartera.t_plan_otros o
             where o.cuenta = t_plan_pago.cuenta
               and o.empresa = t_plan_pago.empresa
               and o.proyecto = t_plan_pago.proyecto
               and o.promesa = t_plan_pago.promesa
               and o.tipo_cuota = t_plan_pago.tipo_cuota
               and o.cuota = t_plan_pago.cuota
               and round(o.monto_pagado, 2) < round(o.monto, 2)
           )
          then 2 else estado end,
        modifico_fecha = now()
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and fecha = v_cuota.fecha
      and tipo_cuota = v_cuota.tipo_cuota
      and cuota = v_cuota.cuota;

    insert into cartera.t_detalle_recibo_caja (
      cuenta, empresa, proyecto, serie_recibo, recibo, fecha_cuota, tipo_cuota, cuota,
      capital, intereses, mora, otros
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_serie, p_recibo, v_cuota.fecha, v_cuota.tipo_cuota, v_cuota.cuota,
      v_capital, 0, 0, 0
    );
  end loop;

  if v_monto > 0 then
    select coalesce(max(cuota), 0) + 1
      into v_secuencia
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and tipo_cuota = 3
      and fecha = p_fecha;

    insert into cartera.t_detalle_recibo_caja (
      cuenta, empresa, proyecto, serie_recibo, recibo, fecha_cuota, tipo_cuota, cuota,
      capital, intereses, mora, otros
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_serie, p_recibo, p_fecha, 3, v_secuencia,
      v_monto, 0, 0, 0
    );

    insert into cartera.t_plan_pago (
      cuenta, empresa, proyecto, promesa, fecha, tipo_cuota, cuota,
      capital, capital_pagado, interes, interes_pagado, mora, mora_pagado,
      otros, estado, renegociada, modifico_fecha
    ) values (
      p_cuenta, p_empresa, p_proyecto, p_promesa, p_fecha, 3, v_secuencia,
      v_monto, v_monto, 0, 0, 0, 0,
      0, 2, 0, now()
    );

    perform cartera.fn_plan_pago_reconstruir_abono(
      p_cuenta, p_empresa, p_proyecto, p_promesa, p_fecha, p_efecto
    );
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION cartera.fn_armar_estado_cuenta(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_fecha date
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  v_fecha_promesa date;
  v_valor numeric;
  v_estado smallint;
  v_eng_monto numeric;
  v_eng_primer numeric;
  v_eng_plazo integer;
  v_forma smallint;
  v_fin_monto numeric;
  v_fin_plazo integer;
  v_fin_tasa numeric;
  v_fin_fecha date;
  v_hasta date;
  v_recibo record;
  v_reno record;
  v_abiertas integer;
  v_cierre date;
  v_pagada boolean;
  v_aplicadas timestamptz[] := array[]::timestamptz[];
begin
  select fecha, valor_lote, estado
    into v_fecha_promesa, v_valor, v_estado
  from cartera.t_promesa
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa
  for update;

  if not found then
    raise exception 'Promesa no encontrada.';
  end if;

  select enganche_monto, enganche_primer, enganche_plazo,
         financiamiento_forma, financiamiento_monto, financiamiento_plazo,
         financiamiento_tasa_interes, financiamiento_fecha_primera_cuota
    into v_eng_monto, v_eng_primer, v_eng_plazo,
         v_forma, v_fin_monto, v_fin_plazo, v_fin_tasa, v_fin_fecha
  from cartera.t_promesa_parametros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and inicial = 1
  order by apartir_de
  limit 1;

  if not found then
    select monto_enganche, primer_enganche, plazo_enganche,
           forma_financiamiento, monto_financiamiento, plazo_financiamiento,
           interes_anual, fecha_financiamiento
      into v_eng_monto, v_eng_primer, v_eng_plazo,
           v_forma, v_fin_monto, v_fin_plazo, v_fin_tasa, v_fin_fecha
    from cartera.t_promesa
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and numero = p_promesa;
  end if;
  if coalesce(v_forma, 1) <> 1 then
    raise exception 'La forma de calculo no esta disponible.';
  end if;

  select greatest(
    current_date,
    coalesce(p_fecha, current_date),
    coalesce((
      select max(fecha)
      from cartera.t_recibo_caja
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and estado <> 99
        and coalesce(tipo_ingreso, 0) = 0
    ), current_date),
    coalesce((
      select max((apartir_de at time zone 'UTC')::date)
      from cartera.t_promesa_parametros
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
    ), current_date)
  ) into v_hasta;

  perform 1
  from cartera.t_recibo_caja
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and estado <> 99
  for update;

  delete from cartera.t_detalle_recibo_otros d
  using cartera.t_recibo_caja r
  where r.cuenta = d.cuenta
    and r.empresa = d.empresa
    and r.proyecto = d.proyecto
    and r.serie = d.serie_recibo
    and r.numero = d.recibo
    and r.cuenta = p_cuenta
    and r.empresa = p_empresa
    and r.proyecto = p_proyecto
    and r.promesa = p_promesa
    and r.estado <> 99
    and coalesce(r.tipo_ingreso, 0) = 0;

  delete from cartera.t_detalle_recibo_caja d
  using cartera.t_recibo_caja r
  where r.cuenta = d.cuenta
    and r.empresa = d.empresa
    and r.proyecto = d.proyecto
    and r.serie = d.serie_recibo
    and r.numero = d.recibo
    and r.cuenta = p_cuenta
    and r.empresa = p_empresa
    and r.proyecto = p_proyecto
    and r.promesa = p_promesa
    and r.estado <> 99
    and coalesce(r.tipo_ingreso, 0) = 0;

  delete from cartera.t_plan_otros
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa;

  delete from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa;

  perform cartera.fn_plan_pago_insertar_enganche(
    p_cuenta, p_empresa, p_proyecto, p_promesa,
    v_eng_monto, v_eng_primer, v_eng_plazo, v_fecha_promesa,
    0::smallint
  );

  v_fin_fecha := case
    when v_fin_fecha is null or v_fin_fecha = date '1900-01-01' then v_fecha_promesa
    else v_fin_fecha
  end;

  perform cartera.fn_plan_pago_insertar_financiamiento(
    p_cuenta, p_empresa, p_proyecto, p_promesa,
    v_fin_monto, v_fin_plazo, v_fin_tasa, v_fin_fecha,
    (case when round(coalesce(v_eng_monto, 0), 2) = 0 then 0 else 3 end)::smallint
  );

  perform cartera.fn_plan_pago_generar_otros(
    p_cuenta, p_empresa, p_proyecto, p_promesa, v_eng_monto
  );

  for v_recibo in
    select serie, numero, fecha, monto, mora, tasa_cambio, secuencia, abono_capital
    from cartera.t_recibo_caja
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and estado <> 99
      and coalesce(tipo_ingreso, 0) = 0
      and fecha <= v_hasta
    order by fecha, secuencia, serie, numero
  loop
    for v_reno in
      select apartir_de
      from cartera.t_promesa_parametros
      where cuenta = p_cuenta
        and empresa = p_empresa
        and proyecto = p_proyecto
        and promesa = p_promesa
        and inicial = 0
        and apartir_de <> all (v_aplicadas)
        and (apartir_de at time zone 'UTC')::date <= v_recibo.fecha
      order by apartir_de
    loop
      perform cartera.fn_plan_pago_aplicar_renegociacion(
        p_cuenta, p_empresa, p_proyecto, p_promesa, v_reno.apartir_de
      );
      v_aplicadas := v_aplicadas || v_reno.apartir_de;
    end loop;

    if coalesce(v_recibo.abono_capital, 0) in (1, 2) then
      perform cartera.fn_plan_pago_aplicar_abono(
        p_cuenta, p_empresa, p_proyecto, p_promesa,
        v_recibo.serie, v_recibo.numero, v_recibo.fecha,
        v_recibo.monto, v_recibo.tasa_cambio, v_recibo.abono_capital
      );
    else
      perform cartera.fn_plan_pago_aplicar_recibo(
        p_cuenta, p_empresa, p_proyecto, p_promesa,
        v_recibo.serie, v_recibo.numero, v_recibo.fecha,
        v_recibo.monto, v_recibo.mora, v_recibo.tasa_cambio
      );
    end if;
  end loop;

  for v_reno in
    select apartir_de
    from cartera.t_promesa_parametros
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and inicial = 0
      and apartir_de <> all (v_aplicadas)
      and (apartir_de at time zone 'UTC')::date <= v_hasta
    order by apartir_de
  loop
    perform cartera.fn_plan_pago_aplicar_renegociacion(
      p_cuenta, p_empresa, p_proyecto, p_promesa, v_reno.apartir_de
    );
  end loop;

  update cartera.t_plan_pago
  set estado = case
        when fecha < v_hasta then 1
        else 0
      end,
      modifico_fecha = now()
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and estado <> 2
    and fecha < (v_hasta + interval '1 month')::date;

  perform cartera.fn_plan_pago_calcular_mora(
    p_cuenta, p_empresa, p_proyecto, p_promesa, v_hasta
  );

  select count(*)
    into v_abiertas
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and (
      estado <> 2
      or exists (
        select 1
        from cartera.t_plan_otros o
        where o.cuenta = t_plan_pago.cuenta
          and o.empresa = t_plan_pago.empresa
          and o.proyecto = t_plan_pago.proyecto
          and o.promesa = t_plan_pago.promesa
          and o.tipo_cuota = t_plan_pago.tipo_cuota
          and o.cuota = t_plan_pago.cuota
          and o.monto > o.monto_pagado
      )
    );

  v_pagada := coalesce(v_abiertas, 0) = 0
          and exists (
            select 1
            from cartera.t_plan_pago
            where cuenta = p_cuenta
              and empresa = p_empresa
              and proyecto = p_proyecto
              and promesa = p_promesa
          );

  if v_pagada and v_estado = 1 then
    select max(fecha)
      into v_cierre
    from cartera.t_recibo_caja
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and estado <> 99
      and coalesce(tipo_ingreso, 0) = 0;

    update cartera.t_promesa
    set estado = 2,
        fecha_cancelacion = coalesce(v_cierre, v_hasta),
        modifico_fecha = now()
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and numero = p_promesa;
  elsif not v_pagada and v_estado = 2 then
    update cartera.t_promesa
    set estado = 1,
        fecha_cancelacion = null,
        modifico_fecha = now()
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and numero = p_promesa;
  end if;

  return jsonb_build_object('ok', true, 'promesa_pagada', v_pagada);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_plan_pago_sumar_mes(date, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_plan_pago_sumar_mes(date, integer) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_plan_pago_insertar_enganche(character varying, integer, integer, bigint, numeric, numeric, integer, date, smallint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_plan_pago_insertar_enganche(character varying, integer, integer, bigint, numeric, numeric, integer, date, smallint) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_plan_pago_insertar_financiamiento(character varying, integer, integer, bigint, numeric, integer, numeric, date, smallint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_plan_pago_insertar_financiamiento(character varying, integer, integer, bigint, numeric, integer, numeric, date, smallint) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_plan_pago_generar_otros(character varying, integer, integer, bigint, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_plan_pago_generar_otros(character varying, integer, integer, bigint, numeric) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_plan_pago_calcular_mora(character varying, integer, integer, bigint, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_plan_pago_calcular_mora(character varying, integer, integer, bigint, date) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_plan_pago_aplicar_renegociacion(character varying, integer, integer, bigint, timestamp with time zone) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_plan_pago_aplicar_renegociacion(character varying, integer, integer, bigint, timestamp with time zone) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_plan_pago_aplicar_recibo(character varying, integer, integer, bigint, character varying, bigint, date, numeric, numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_plan_pago_aplicar_recibo(character varying, integer, integer, bigint, character varying, bigint, date, numeric, numeric, numeric) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_plan_pago_reconstruir_abono(character varying, integer, integer, bigint, date, smallint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_plan_pago_reconstruir_abono(character varying, integer, integer, bigint, date, smallint) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_plan_pago_aplicar_abono(character varying, integer, integer, bigint, character varying, bigint, date, numeric, numeric, smallint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_plan_pago_aplicar_abono(character varying, integer, integer, bigint, character varying, bigint, date, numeric, numeric, smallint) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_armar_estado_cuenta(character varying, integer, integer, bigint, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_armar_estado_cuenta(character varying, integer, integer, bigint, date) TO service_role;
