-- Notas Abono y Notas Abono Capital.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Antes: scripts/fn_armar_estado_cuenta.sql, scripts/fn_registrar_pago_cuotas.sql
-- y scripts/fn_registrar_abono_capital.sql.
--
-- Graba el recibo en t_recibo_caja con serie NA, sin forma de pago y sin
-- transaccion bancaria. El correlativo de la serie NA es siempre automatico.
-- El comentario queda en observaciones.
-- El plan lo rearma fn_armar_estado_cuenta en la misma transaccion.
-- El historial del recibo queda en esta funcion. Si algo falla, no queda nada.
--
-- El lock optimista es t_promesa.modifico_fecha, el que la pantalla leyo al
-- elegir la promesa.
--
-- Si un proyecto ya uso la serie NA para recibos con forma de pago, el
-- script se detiene. Esos recibos siguen siendo pagos y hay que renombrar
-- la serie antes de reservar NA para Notas Abono.

DO $na_existente$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM cartera.t_recibo_caja
    WHERE upper(btrim(serie)) = 'NA'
      AND coalesce(forma_pago, 0) <> 0
  ) THEN
    RAISE EXCEPTION 'Ya existen recibos con serie NA y forma de pago. Renombra esa serie antes de reservar NA para Notas Abono.';
  END IF;
END
$na_existente$;

INSERT INTO cartera.t_menu (
  indice, menu_array, nombre, tipo_pantalla, mantenimiento, agregar, modificar, eliminar, consultar
) VALUES
  ('NOT.ABO', 'Cuentas Cobrar', 'Nota Abono', 1, 0, 1, 0, 0, 1),
  ('NOT.ABC', 'Cuentas Cobrar', 'Nota Abono Capital', 1, 0, 1, 0, 0, 1)
ON CONFLICT (indice) DO UPDATE
SET menu_array = EXCLUDED.menu_array,
    nombre = EXCLUDED.nombre,
    mantenimiento = EXCLUDED.mantenimiento,
    agregar = EXCLUDED.agregar,
    consultar = EXCLUDED.consultar;

INSERT INTO cartera.t_menu_usuario (
  cuenta, userid, indice, agregar, modificar, eliminar, anular, consultar
)
SELECT cuenta, userid, 'NOT.ABO', agregar, 0, 0, 0, consultar
FROM cartera.t_menu_usuario
WHERE indice = 'PAG.CUO'
ON CONFLICT (cuenta, userid, indice) DO NOTHING;

INSERT INTO cartera.t_menu_usuario (
  cuenta, userid, indice, agregar, modificar, eliminar, anular, consultar
)
SELECT cuenta, userid, 'NOT.ABC', agregar, 0, 0, 0, consultar
FROM cartera.t_menu_usuario
WHERE indice = 'ABO.CAP'
ON CONFLICT (cuenta, userid, indice) DO NOTHING;

INSERT INTO cartera.t_serie_recibo (
  cuenta, empresa, proyecto, serie, serie_factura, dias_fecha, correlativo, formato,
  predeterminado, recibo_automatico, activo,
  agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
)
SELECT
  p.cuenta, p.empresa, p.codigo, 'NA', NULL, 0, 0, 0,
  0, 1, 1,
  p.agrego_usuario, now(), p.agrego_usuario, now()
FROM cartera.t_proyecto p
WHERE NOT EXISTS (
  SELECT 1
  FROM cartera.t_serie_recibo s
  WHERE s.cuenta = p.cuenta
    AND s.empresa = p.empresa
    AND s.proyecto = p.codigo
    AND s.serie = 'NA'
);

-- La serie NA no admite correlativo manual. Si ya existia, queda automatica.
UPDATE cartera.t_serie_recibo
SET recibo_automatico = 1,
    correlativo = 0,
    activo = 1,
    predeterminado = 0
WHERE upper(btrim(serie)) = 'NA'
  AND (
    coalesce(recibo_automatico, 0) <> 1
    OR coalesce(correlativo, 0) <> 0
    OR coalesce(activo, 0) <> 1
    OR coalesce(predeterminado, 0) <> 0
  );

CREATE OR REPLACE FUNCTION cartera.fn_asegurar_serie_na(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_usuario uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
begin
  if exists (
    select 1
    from cartera.t_recibo_caja
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and upper(btrim(serie)) = 'NA'
      and coalesce(forma_pago, 0) <> 0
  ) then
    raise exception 'La serie NA de este proyecto ya tiene recibos con forma de pago. Renombrala antes de registrar notas de abono.';
  end if;

  insert into cartera.t_serie_recibo (
    cuenta, empresa, proyecto, serie, serie_factura, dias_fecha, correlativo, formato,
    predeterminado, recibo_automatico, activo,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, 'NA', null, 0, 0, 0,
    0, 1, 1,
    p_usuario, now(), p_usuario, now()
  )
  on conflict (cuenta, empresa, proyecto, serie) do update
    set recibo_automatico = 1,
        correlativo = 0,
        activo = 1,
        predeterminado = 0;
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_asegurar_serie_na(
  character varying, integer, integer, uuid
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_asegurar_serie_na(
  character varying, integer, integer, uuid
) TO service_role;

DO $drop$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'cartera'
      AND p.proname IN ('fn_registrar_nota_abono', 'fn_registrar_nota_abono_capital')
  LOOP
    EXECUTE 'DROP FUNCTION ' || r.sig;
  END LOOP;
END
$drop$;

CREATE FUNCTION cartera.fn_registrar_nota_abono(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_fecha date,
  p_cobrador integer,
  p_moneda character varying,
  p_tasa_cambio numeric,
  p_monto numeric,
  p_comentario character varying,
  p_usuario uuid,
  p_modifico_fecha timestamp with time zone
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
  v_modifico_fecha timestamptz;
  v_numero bigint;
  v_plan jsonb;
  v_pagada boolean;
  v_despues jsonb;
  v_usuario_email text;
  v_usuario_nombre text;
  v_comentario character varying;
  v_serie character varying := 'NA';
  v_automatico smallint;
begin
  if p_cuenta is null or btrim(p_cuenta) = '' then
    raise exception 'Sesión no válida.';
  end if;
  if coalesce(p_empresa, 0) = 0 or coalesce(p_proyecto, 0) = 0 or coalesce(p_promesa, 0) = 0 then
    raise exception 'Selecciona una promesa valida.';
  end if;
  if p_fecha is null then
    raise exception 'La fecha es requerida.';
  end if;
  if coalesce(p_cobrador, 0) = 0 then
    raise exception 'Selecciona el cobrador.';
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
  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    raise exception 'El comentario es obligatorio.';
  end if;
  if char_length(v_comentario) > 255 then
    raise exception 'El comentario no puede tener mas de 255 caracteres.';
  end if;

  select estado, cliente, fase, manzana, lote, modifico_fecha
    into v_estado, v_cliente, v_fase, v_manzana, v_lote, v_modifico_fecha
  from cartera.t_promesa
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa
  for update;

  if not found then
    raise exception 'Promesa no encontrada.';
  end if;
  if p_modifico_fecha is null or v_modifico_fecha is distinct from p_modifico_fecha then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;
  if v_estado <> 1 then
    raise exception 'Solo se puede registrar una nota de abono de una promesa vigente.';
  end if;

  perform 1
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
  for update;

  if not exists (
    select 1
    from cartera.t_plan_pago
    where cuenta = p_cuenta
      and empresa = p_empresa
      and proyecto = p_proyecto
      and promesa = p_promesa
      and estado <> 2
  ) then
    raise exception 'No hay cuotas pendientes para esta promesa.';
  end if;

  perform cartera.fn_asegurar_serie_na(p_cuenta, p_empresa, p_proyecto, p_usuario);

  select recibo_automatico
    into v_automatico
  from cartera.t_serie_recibo
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and serie = v_serie
  for update;

  if coalesce(v_automatico, 0) <> 1 then
    raise exception 'La serie NA siempre usa correlativo automatico.';
  end if;

  insert into cartera.t_recibo_caja (
    cuenta, empresa, proyecto, serie, fecha, cliente, fase, manzana, lote,
    forma_pago, banco, numero_cuenta, numero_documento, cuenta_deposito, cobrador,
    moneda, tasa_cambio, monto, mora, abono_capital, tipo_ingreso, promesa, reserva, estado,
    observaciones, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_serie, p_fecha, v_cliente, v_fase, v_manzana, v_lote,
    0, 0, null, null, 0, p_cobrador,
    p_moneda, p_tasa_cambio, p_monto, 0, 0, 0, p_promesa, 0, 1,
    v_comentario, p_usuario, now(), p_usuario, now()
  )
  returning numero into v_numero;

  v_plan := cartera.fn_armar_estado_cuenta(
    p_cuenta, p_empresa, p_proyecto, p_promesa, p_fecha
  );
  v_pagada := coalesce((v_plan->>'promesa_pagada')::boolean, false);

  update cartera.t_promesa
  set modifico_usuario = p_usuario,
      modifico_fecha = now()
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa;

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
    and r.serie = v_serie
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
      'serie', v_serie,
      'numero', v_numero,
      'secuencia', v_despues->>'secuencia'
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

CREATE FUNCTION cartera.fn_registrar_nota_abono_capital(
  p_cuenta character varying,
  p_empresa integer,
  p_proyecto integer,
  p_promesa bigint,
  p_fecha date,
  p_cobrador integer,
  p_moneda character varying,
  p_tasa_cambio numeric,
  p_monto numeric,
  p_comentario character varying,
  p_usuario uuid,
  p_modifico_fecha timestamp with time zone,
  p_abono_capital smallint DEFAULT 1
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
  v_modifico_fecha timestamptz;
  v_numero bigint;
  v_plan jsonb;
  v_pagada boolean;
  v_despues jsonb;
  v_usuario_email text;
  v_usuario_nombre text;
  v_monto_base numeric;
  v_minimo numeric;
  v_saldo_capital numeric;
  v_atrasada boolean;
  v_efecto smallint;
  v_comentario character varying;
  v_serie character varying := 'NA';
  v_automatico smallint;
begin
  v_efecto := coalesce(p_abono_capital, 1);
  if v_efecto not in (1, 2) then
    raise exception 'Selecciona si el abono reduce el numero de cuotas o el valor de la cuota.';
  end if;
  if p_cuenta is null or btrim(p_cuenta) = '' then
    raise exception 'Sesión no válida.';
  end if;
  if coalesce(p_empresa, 0) = 0 or coalesce(p_proyecto, 0) = 0 or coalesce(p_promesa, 0) = 0 then
    raise exception 'Selecciona una promesa valida.';
  end if;
  if p_fecha is null then
    raise exception 'La fecha es requerida.';
  end if;
  if coalesce(p_cobrador, 0) = 0 then
    raise exception 'Selecciona el cobrador.';
  end if;
  if p_moneda is null or btrim(p_moneda) = '' then
    raise exception 'Selecciona la moneda.';
  end if;
  if coalesce(p_tasa_cambio, 0) <= 0 then
    raise exception 'La tasa de cambio debe ser mayor a cero.';
  end if;
  if coalesce(p_monto, 0) <= 0 then
    raise exception 'El monto a abonar debe ser mayor a cero.';
  end if;
  v_comentario := btrim(p_comentario);
  if v_comentario is null or v_comentario = '' then
    raise exception 'El comentario es obligatorio.';
  end if;
  if char_length(v_comentario) > 255 then
    raise exception 'El comentario no puede tener mas de 255 caracteres.';
  end if;

  select estado, cliente, fase, manzana, lote, modifico_fecha
    into v_estado, v_cliente, v_fase, v_manzana, v_lote, v_modifico_fecha
  from cartera.t_promesa
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa
  for update;

  if not found then
    raise exception 'Promesa no encontrada.';
  end if;
  if p_modifico_fecha is null or v_modifico_fecha is distinct from p_modifico_fecha then
    raise exception 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  end if;
  if v_estado <> 1 then
    raise exception 'Solo se puede registrar una nota de abono de una promesa vigente.';
  end if;

  perform 1
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
  for update;

  v_plan := cartera.fn_armar_estado_cuenta(
    p_cuenta, p_empresa, p_proyecto, p_promesa, p_fecha
  );

  select exists (
    select 1
    from cartera.t_plan_pago p
    where p.cuenta = p_cuenta
      and p.empresa = p_empresa
      and p.proyecto = p_proyecto
      and p.promesa = p_promesa
      and p.fecha <= p_fecha
      and (
        round(p.capital_pagado, 2) < round(p.capital, 2)
        or round(p.interes_pagado, 2) < round(p.interes, 2)
        or round(p.mora_pagado, 2) < round(p.mora, 2)
        or exists (
          select 1
          from cartera.t_plan_otros o
          where o.cuenta = p.cuenta
            and o.empresa = p.empresa
            and o.proyecto = p.proyecto
            and o.promesa = p.promesa
            and o.tipo_cuota = p.tipo_cuota
            and o.cuota = p.cuota
            and round(o.monto_pagado, 2) < round(o.monto, 2)
        )
      )
  ) into v_atrasada;

  if v_atrasada then
    raise exception 'La promesa debe estar al dia para abonar a capital.';
  end if;

  v_monto_base := round(p_monto * p_tasa_cambio, 2);

  select coalesce(minimo_abono_capital, 0)
    into v_minimo
  from cartera.t_proyecto
  where cuenta = p_cuenta
    and empresa = p_empresa
    and codigo = p_proyecto;

  if coalesce(v_minimo, 0) > 0 and v_monto_base < round(v_minimo, 2) then
    raise exception 'El monto es menor al minimo de abono a capital.';
  end if;

  select coalesce(sum(greatest(round(capital - capital_pagado, 2), 0)), 0)
    into v_saldo_capital
  from cartera.t_plan_pago
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and promesa = p_promesa
    and tipo_cuota in (1, 2);

  if v_saldo_capital <= 0 then
    raise exception 'La promesa no tiene saldo de capital.';
  end if;
  if v_monto_base > v_saldo_capital then
    raise exception 'El monto no puede ser mayor al saldo total de capital.';
  end if;

  perform cartera.fn_asegurar_serie_na(p_cuenta, p_empresa, p_proyecto, p_usuario);

  select recibo_automatico
    into v_automatico
  from cartera.t_serie_recibo
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and serie = v_serie
  for update;

  if coalesce(v_automatico, 0) <> 1 then
    raise exception 'La serie NA siempre usa correlativo automatico.';
  end if;

  insert into cartera.t_recibo_caja (
    cuenta, empresa, proyecto, serie, fecha, cliente, fase, manzana, lote,
    forma_pago, banco, numero_cuenta, numero_documento, cuenta_deposito, cobrador,
    moneda, tasa_cambio, monto, mora, abono_capital, tipo_ingreso, promesa, reserva, estado,
    observaciones, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) values (
    p_cuenta, p_empresa, p_proyecto, v_serie, p_fecha, v_cliente, v_fase, v_manzana, v_lote,
    0, 0, null, null, 0, p_cobrador,
    p_moneda, p_tasa_cambio, p_monto, 0, v_efecto, 0, p_promesa, 0, 1,
    v_comentario, p_usuario, now(), p_usuario, now()
  )
  returning numero into v_numero;

  v_plan := cartera.fn_armar_estado_cuenta(
    p_cuenta, p_empresa, p_proyecto, p_promesa, p_fecha
  );
  v_pagada := coalesce((v_plan->>'promesa_pagada')::boolean, false);

  update cartera.t_promesa
  set modifico_usuario = p_usuario,
      modifico_fecha = now()
  where cuenta = p_cuenta
    and empresa = p_empresa
    and proyecto = p_proyecto
    and numero = p_promesa;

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
    and r.serie = v_serie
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
      'serie', v_serie,
      'numero', v_numero,
      'secuencia', v_despues->>'secuencia'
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

REVOKE EXECUTE ON FUNCTION cartera.fn_registrar_nota_abono(
  character varying, integer, integer, bigint, date, integer,
  character varying, numeric, numeric, character varying, uuid, timestamp with time zone
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_registrar_nota_abono(
  character varying, integer, integer, bigint, date, integer,
  character varying, numeric, numeric, character varying, uuid, timestamp with time zone
) TO service_role;

REVOKE EXECUTE ON FUNCTION cartera.fn_registrar_nota_abono_capital(
  character varying, integer, integer, bigint, date, integer,
  character varying, numeric, numeric, character varying, uuid, timestamp with time zone, smallint
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_registrar_nota_abono_capital(
  character varying, integer, integer, bigint, date, integer,
  character varying, numeric, numeric, character varying, uuid, timestamp with time zone, smallint
) TO service_role;

DO $roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION cartera.fn_asegurar_serie_na(character varying, integer, integer, uuid) FROM anon';
    EXECUTE 'REVOKE ALL ON FUNCTION cartera.fn_registrar_nota_abono(character varying, integer, integer, bigint, date, integer, character varying, numeric, numeric, character varying, uuid, timestamp with time zone) FROM anon';
    EXECUTE 'REVOKE ALL ON FUNCTION cartera.fn_registrar_nota_abono_capital(character varying, integer, integer, bigint, date, integer, character varying, numeric, numeric, character varying, uuid, timestamp with time zone, smallint) FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON FUNCTION cartera.fn_asegurar_serie_na(character varying, integer, integer, uuid) FROM authenticated';
    EXECUTE 'REVOKE ALL ON FUNCTION cartera.fn_registrar_nota_abono(character varying, integer, integer, bigint, date, integer, character varying, numeric, numeric, character varying, uuid, timestamp with time zone) FROM authenticated';
    EXECUTE 'REVOKE ALL ON FUNCTION cartera.fn_registrar_nota_abono_capital(character varying, integer, integer, bigint, date, integer, character varying, numeric, numeric, character varying, uuid, timestamp with time zone, smallint) FROM authenticated';
  END IF;
END
$roles$;
