-- Crea una reserva y deja el historial del lote y de la reserva en la misma transacción.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Si cualquier paso falla, no se graba nada.
-- La pantalla llama a cartera.fn_crear_reserva.
--
--   1. Bloquea el lote y comprueba disponibilidad (modifico_fecha)
--   2. INSERT t_reserva
--   3. INSERT t_recibo_caja
--   4. INSERT t_detalle_recibo_caja
--   5. INSERT t_transaccion_bancaria si la forma de pago es depósito (3) o transferencia (4)
--   6. UPDATE t_reserva con el número real del recibo
--   7. UPDATE t_lote como reservado
--   8. INSERT t_audit_log de t_lote (UPDATE), t_reserva (INSERT) y t_recibo_caja (INSERT)

DO $drop$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'cartera'
       AND p.proname = 'fn_crear_reserva'
  LOOP
    EXECUTE format('DROP FUNCTION cartera.fn_crear_reserva(%s)', r.args);
  END LOOP;
END
$drop$;

CREATE OR REPLACE FUNCTION cartera.fn_crear_reserva (
  p_cuenta varchar,
  p_empresa integer,
  p_proyecto integer,
  p_fase integer,
  p_manzana varchar,
  p_lote varchar,
  p_cliente bigint,
  p_vendedor integer,
  p_cobrador integer,
  p_serie varchar,
  p_recibo_automatico smallint,
  p_recibo_manual bigint,
  p_fecha date,
  p_monto numeric,
  p_forma_pago smallint,
  p_banco integer,
  p_numero_cuenta varchar,
  p_numero_documento varchar,
  p_cuenta_deposito integer,
  p_moneda varchar,
  p_tasa_cambio numeric,
  p_agrego_usuario uuid,
  p_lote_modifico_fecha timestamp,
  p_cliente_nombre varchar,
  p_fase_nombre varchar
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, cartera
AS $$
DECLARE
  v_reserva_numero      bigint;
  v_recibo_numero       bigint;
  v_tipo_transaccion    smallint;
  v_transaccion_numero  varchar(11);
  v_lote_recibo         bigint;
  v_lote_promesa        bigint;
  v_lote_fecha          timestamp;
  v_lote_antes          jsonb;
  v_lote_despues        jsonb;
  v_reserva_despues     jsonb;
  v_recibo_despues      jsonb;
  v_usuario_email       text;
  v_usuario_nombre      text;
BEGIN
  BEGIN
    SELECT au.email
      INTO v_usuario_email
      FROM auth.users au
     WHERE au.id = p_agrego_usuario;
  EXCEPTION WHEN OTHERS THEN
    v_usuario_email := NULL;
  END;

  SELECT NULLIF(btrim(concat_ws(' ', tu.nombres, tu.apellidos)), '')
    INTO v_usuario_nombre
    FROM cartera.t_usuario tu
   WHERE tu.cuenta = p_cuenta
     AND tu.userid = p_agrego_usuario;

  SELECT jsonb_build_object(
           'cuenta', cuenta,
           'empresa', empresa,
           'proyecto', proyecto,
           'fase', fase,
           'manzana', manzana,
           'codigo', codigo,
           'moneda', moneda,
           'valor', valor,
           'extension', extension,
           'finca', finca,
           'folio', folio,
           'libro', libro,
           'norte', norte,
           'sur', sur,
           'este', este,
           'oeste', oeste,
           'otro', otro,
           'promesa', promesa,
           'recibo_serie', recibo_serie,
           'recibo_numero', recibo_numero,
           'agrego_usuario', agrego_usuario,
           'agrego_fecha', agrego_fecha,
           'modifico_usuario', modifico_usuario,
           'modifico_fecha', modifico_fecha
         ),
         recibo_numero,
         promesa,
         modifico_fecha
    INTO v_lote_antes, v_lote_recibo, v_lote_promesa, v_lote_fecha
    FROM cartera.t_lote
   WHERE cuenta = p_cuenta
     AND empresa = p_empresa
     AND proyecto = p_proyecto
     AND fase = p_fase
     AND manzana = p_manzana
     AND codigo = p_lote
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Lote no encontrado.');
  END IF;

  IF v_lote_recibo <> 0 THEN
    RETURN jsonb_build_object('ok', false, 'error',
      'El lote ya fue reservado. Recarga los datos e intenta de nuevo.');
  END IF;

  IF v_lote_promesa <> 0 THEN
    RETURN jsonb_build_object('ok', false, 'error',
      'El lote ya fue vendido. Recarga los datos e intenta de nuevo.');
  END IF;

  IF v_lote_fecha <> p_lote_modifico_fecha THEN
    RETURN jsonb_build_object('ok', false, 'error',
      'El lote fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.');
  END IF;

  INSERT INTO cartera.t_reserva (
    cuenta, empresa, proyecto, fase, manzana, lote, cliente, vendedor, recibo_serie, estado,
    agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
  ) VALUES (
    p_cuenta, p_empresa, p_proyecto, p_fase, p_manzana, p_lote, p_cliente, p_vendedor, p_serie, 1,
    p_agrego_usuario, now(), p_agrego_usuario, now()
  )
  RETURNING numero INTO v_reserva_numero;

  IF p_recibo_automatico = 1 THEN
    INSERT INTO cartera.t_recibo_caja (
      cuenta, empresa, proyecto, serie, fecha, cliente, fase, manzana, lote,
      forma_pago, banco, numero_cuenta, numero_documento, cuenta_deposito, cobrador,
      moneda, tasa_cambio, monto, reserva, estado,
      agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
    ) VALUES (
      p_cuenta, p_empresa, p_proyecto, p_serie, p_fecha, p_cliente, p_fase, p_manzana, p_lote,
      p_forma_pago, p_banco, p_numero_cuenta, p_numero_documento, p_cuenta_deposito, p_cobrador,
      p_moneda, p_tasa_cambio, p_monto, v_reserva_numero, 1,
      p_agrego_usuario, now(), p_agrego_usuario, now()
    )
    RETURNING numero INTO v_recibo_numero;
  ELSE
    v_recibo_numero := p_recibo_manual;

    INSERT INTO cartera.t_recibo_caja (
      cuenta, empresa, proyecto, serie, numero, fecha, cliente, fase, manzana, lote,
      forma_pago, banco, numero_cuenta, numero_documento, cuenta_deposito, cobrador,
      moneda, tasa_cambio, monto, reserva, estado,
      agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha
    ) VALUES (
      p_cuenta, p_empresa, p_proyecto, p_serie, p_recibo_manual, p_fecha, p_cliente, p_fase, p_manzana, p_lote,
      p_forma_pago, p_banco, p_numero_cuenta, p_numero_documento, p_cuenta_deposito, p_cobrador,
      p_moneda, p_tasa_cambio, p_monto, v_reserva_numero, 1,
      p_agrego_usuario, now(), p_agrego_usuario, now()
    );
  END IF;

  INSERT INTO cartera.t_detalle_recibo_caja (
    cuenta, empresa, proyecto, serie_recibo, recibo, fecha_cuota, tipo_cuota, capital
  ) VALUES (
    p_cuenta, p_empresa, p_proyecto, p_serie, v_recibo_numero, p_fecha, 1, p_monto
  );

  IF p_forma_pago IN (3, 4) THEN
    IF p_forma_pago = 3 THEN
      v_tipo_transaccion := 2;
    ELSE
      v_tipo_transaccion := 5;
    END IF;

    INSERT INTO cartera.t_transaccion_bancaria (
      cuenta, empresa, proyecto, cuenta_bancaria, tipo_transaccion, fecha, numero_documento, valor,
      tipo_saldo, a_nombre_de, comentario, estado, usuario_agrego, fecha_agrego, usuario_modifico, fecha_modifico
    ) VALUES (
      p_cuenta, p_empresa, p_proyecto, p_cuenta_deposito, v_tipo_transaccion, p_fecha, p_numero_documento, p_monto,
      2, p_cliente_nombre,
      'RESERVA LOTE ' || p_lote || ', MANZANA ' || p_manzana || ', FASE ' || p_fase_nombre,
      1, p_agrego_usuario, now(), p_agrego_usuario, now()
    )
    RETURNING numero_transaccion INTO v_transaccion_numero;

    UPDATE cartera.t_recibo_caja
       SET transaccion_bancaria = v_transaccion_numero
     WHERE cuenta = p_cuenta
       AND empresa = p_empresa
       AND proyecto = p_proyecto
       AND serie = p_serie
       AND numero = v_recibo_numero;
  END IF;

  UPDATE cartera.t_reserva
     SET recibo_numero = v_recibo_numero
   WHERE cuenta = p_cuenta
     AND empresa = p_empresa
     AND proyecto = p_proyecto
     AND numero = v_reserva_numero
  RETURNING jsonb_build_object(
    'cuenta', cuenta,
    'numero', numero,
    'empresa', empresa,
    'proyecto', proyecto,
    'fase', fase,
    'manzana', manzana,
    'lote', lote,
    'cliente', cliente,
    'vendedor', vendedor,
    'recibo_serie', recibo_serie,
    'recibo_numero', recibo_numero,
    'estado', estado,
    'agrego_usuario', agrego_usuario,
    'agrego_fecha', agrego_fecha,
    'modifico_usuario', modifico_usuario,
    'modifico_fecha', modifico_fecha
  )
    INTO v_reserva_despues;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se pudo completar la reserva.';
  END IF;

  UPDATE cartera.t_lote
     SET recibo_serie = p_serie,
         recibo_numero = v_recibo_numero,
         modifico_usuario = p_agrego_usuario,
         modifico_fecha = now()::timestamp
   WHERE cuenta = p_cuenta
     AND empresa = p_empresa
     AND proyecto = p_proyecto
     AND fase = p_fase
     AND manzana = p_manzana
     AND codigo = p_lote
     AND modifico_fecha IS NOT DISTINCT FROM p_lote_modifico_fecha
  RETURNING jsonb_build_object(
    'cuenta', cuenta,
    'empresa', empresa,
    'proyecto', proyecto,
    'fase', fase,
    'manzana', manzana,
    'codigo', codigo,
    'moneda', moneda,
    'valor', valor,
    'extension', extension,
    'finca', finca,
    'folio', folio,
    'libro', libro,
    'norte', norte,
    'sur', sur,
    'este', este,
    'oeste', oeste,
    'otro', otro,
    'promesa', promesa,
    'recibo_serie', recibo_serie,
    'recibo_numero', recibo_numero,
    'agrego_usuario', agrego_usuario,
    'agrego_fecha', agrego_fecha,
    'modifico_usuario', modifico_usuario,
    'modifico_fecha', modifico_fecha
  )
    INTO v_lote_despues;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El lote fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  END IF;

  SELECT jsonb_build_object(
           'cuenta', cuenta,
           'empresa', empresa,
           'proyecto', proyecto,
           'serie', serie,
           'numero', numero,
           'fecha', fecha,
           'promesa', promesa,
           'reserva', reserva,
           'cliente', cliente,
           'fase', fase,
           'manzana', manzana,
           'lote', lote,
           'forma_pago', forma_pago,
           'banco', banco,
           'numero_cuenta', numero_cuenta,
           'numero_documento', numero_documento,
           'cuenta_deposito', cuenta_deposito,
           'transaccion_bancaria', transaccion_bancaria,
           'cobrador', cobrador,
           'moneda', moneda,
           'tasa_cambio', tasa_cambio,
           'monto', monto,
           'mora', mora,
           'abono_capital', abono_capital,
           'tipo_ingreso', tipo_ingreso,
           'factura_serie', factura_serie,
           'factura_numero', factura_numero,
           'observaciones', observaciones,
           'estado', estado,
           'agrego_usuario', agrego_usuario,
           'agrego_fecha', agrego_fecha,
           'modifico_usuario', modifico_usuario,
           'modifico_fecha', modifico_fecha,
           'secuencia', secuencia
         )
    INTO v_recibo_despues
    FROM cartera.t_recibo_caja
   WHERE cuenta = p_cuenta
     AND empresa = p_empresa
     AND proyecto = p_proyecto
     AND serie = p_serie
     AND numero = v_recibo_numero;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se pudo completar el recibo.';
  END IF;

  INSERT INTO cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) VALUES (
    't_lote',
    'UPDATE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'fase', p_fase,
      'manzana', p_manzana,
      'codigo', p_lote
    ),
    v_lote_antes,
    v_lote_despues,
    p_agrego_usuario,
    v_usuario_email,
    v_usuario_nombre
  ), (
    't_reserva',
    'INSERT',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'numero', v_reserva_numero
    ),
    NULL,
    v_reserva_despues,
    p_agrego_usuario,
    v_usuario_email,
    v_usuario_nombre
  ), (
    't_recibo_caja',
    'INSERT',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'serie', p_serie,
      'numero', v_recibo_numero,
      'secuencia', v_recibo_despues->>'secuencia'
    ),
    NULL,
    v_recibo_despues,
    p_agrego_usuario,
    v_usuario_email,
    v_usuario_nombre
  );

  RETURN jsonb_build_object('ok', true, 'numero', v_reserva_numero, 'recibo', v_recibo_numero);

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('ok', false, 'error', SQLERRM);
END;
$$;

REVOKE EXECUTE ON FUNCTION cartera.fn_crear_reserva(
  varchar, integer, integer, integer, varchar, varchar,
  bigint, integer, integer, varchar, smallint, bigint,
  date, numeric, smallint, integer, varchar, varchar,
  integer, varchar, numeric, uuid, timestamp, varchar, varchar
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_crear_reserva(
  varchar, integer, integer, integer, varchar, varchar,
  bigint, integer, integer, varchar, smallint, bigint,
  date, numeric, smallint, integer, varchar, varchar,
  integer, varchar, numeric, uuid, timestamp, varchar, varchar
) TO service_role;
