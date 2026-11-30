-- Desiste una reserva abierta y libera el lote, en una sola transacción.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Si la reserva o el lote cambiaron de modifico_fecha, no se graba nada.
-- La pantalla llama a cartera.fn_desistir_reserva.

CREATE OR REPLACE FUNCTION cartera.fn_desistir_reserva(
  p_cuenta varchar,
  p_empresa integer,
  p_proyecto integer,
  p_fase integer,
  p_manzana varchar,
  p_lote varchar,
  p_numero bigint,
  p_reserva_modifico_fecha timestamptz,
  p_lote_modifico_fecha timestamp,
  p_usuario uuid,
  p_usuario_email text,
  p_usuario_nombre text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, cartera
AS $$
DECLARE
  v_lote_antes jsonb;
  v_lote_despues jsonb;
  v_lote_fecha timestamp;
  v_reserva_antes jsonb;
  v_reserva_despues jsonb;
  v_reserva_fecha timestamptz;
  v_estado smallint;
  v_empresa integer;
  v_proyecto integer;
  v_fase integer;
  v_manzana varchar;
  v_lote varchar;
  v_conflicto text := 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
BEGIN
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
         modifico_fecha
    INTO v_lote_antes, v_lote_fecha
    FROM cartera.t_lote
   WHERE cuenta = p_cuenta
     AND empresa = p_empresa
     AND proyecto = p_proyecto
     AND fase = p_fase
     AND manzana = p_manzana
     AND codigo = p_lote
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lote no encontrado.';
  END IF;

  IF v_lote_fecha IS DISTINCT FROM p_lote_modifico_fecha THEN
    RAISE EXCEPTION '%', v_conflicto;
  END IF;

  SELECT jsonb_build_object(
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
         ),
         modifico_fecha,
         estado,
         empresa,
         proyecto,
         fase,
         manzana,
         lote
    INTO v_reserva_antes, v_reserva_fecha, v_estado, v_empresa, v_proyecto, v_fase, v_manzana, v_lote
    FROM cartera.t_reserva
   WHERE cuenta = p_cuenta
     AND empresa = p_empresa
     AND proyecto = p_proyecto
     AND numero = p_numero
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registro no encontrado.';
  END IF;

  IF v_reserva_fecha IS DISTINCT FROM p_reserva_modifico_fecha THEN
    RAISE EXCEPTION '%', v_conflicto;
  END IF;

  IF v_estado <> 1 THEN
    RAISE EXCEPTION 'La reserva no está abierta.';
  END IF;

  IF v_empresa IS DISTINCT FROM p_empresa
     OR v_proyecto IS DISTINCT FROM p_proyecto
     OR v_fase IS DISTINCT FROM p_fase
     OR v_manzana IS DISTINCT FROM p_manzana
     OR v_lote IS DISTINCT FROM p_lote THEN
    RAISE EXCEPTION 'La reserva no corresponde al lote.';
  END IF;

  UPDATE cartera.t_lote
     SET recibo_serie = NULL,
         recibo_numero = 0,
         modifico_usuario = p_usuario,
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
    RAISE EXCEPTION '%', v_conflicto;
  END IF;

  UPDATE cartera.t_reserva
     SET estado = 4,
         modifico_usuario = p_usuario,
         modifico_fecha = now()
   WHERE cuenta = p_cuenta
     AND empresa = p_empresa
     AND proyecto = p_proyecto
     AND numero = p_numero
     AND modifico_fecha IS NOT DISTINCT FROM p_reserva_modifico_fecha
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
    RAISE EXCEPTION '%', v_conflicto;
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
    p_usuario,
    p_usuario_email,
    p_usuario_nombre
  ), (
    't_reserva',
    'UPDATE',
    p_cuenta,
    jsonb_build_object(
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'numero', p_numero
    ),
    v_reserva_antes,
    v_reserva_despues,
    p_usuario,
    p_usuario_email,
    p_usuario_nombre
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION cartera.fn_desistir_reserva(
  varchar, integer, integer, integer, varchar, varchar, bigint, timestamptz, timestamp, uuid, text, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_desistir_reserva(
  varchar, integer, integer, integer, varchar, varchar, bigint, timestamptz, timestamp, uuid, text, text
) TO service_role;
