-- Anula una transacción bancaria y libera los recibos que tenía depositados.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- Si ya existe la versión sin comentario, el DROP de abajo la reemplaza.
-- La pantalla llama a cartera.fn_anular_transaccion_bancaria.

DROP FUNCTION IF EXISTS cartera.fn_anular_transaccion_bancaria(
  varchar, integer, integer, integer, varchar, timestamptz, uuid, text, text
);

CREATE OR REPLACE FUNCTION cartera.fn_anular_transaccion_bancaria(
  p_cuenta varchar,
  p_empresa integer,
  p_proyecto integer,
  p_cuenta_bancaria integer,
  p_numero_transaccion varchar,
  p_fecha_modifico timestamptz,
  p_usuario uuid,
  p_usuario_email text,
  p_usuario_nombre text,
  p_comentario text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, cartera
AS $$
DECLARE
  v_trx cartera.t_transaccion_bancaria%ROWTYPE;
  v_despues cartera.t_transaccion_bancaria%ROWTYPE;
  v_recibo cartera.t_recibo_caja%ROWTYPE;
  v_recibo_despues cartera.t_recibo_caja%ROWTYPE;
  v_estado_antes text;
  v_estado_despues text;
  v_nota text;
  v_comentario text;
BEGIN
  SELECT *
    INTO v_trx
    FROM cartera.t_transaccion_bancaria
   WHERE cuenta = p_cuenta
     AND empresa = p_empresa
     AND proyecto = p_proyecto
     AND cuenta_bancaria = p_cuenta_bancaria
     AND numero_transaccion = p_numero_transaccion
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transacción no encontrada.';
  END IF;

  IF p_fecha_modifico IS NULL OR v_trx.fecha_modifico IS DISTINCT FROM p_fecha_modifico THEN
    RAISE EXCEPTION 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  END IF;

  IF v_trx.estado = 2 THEN
    RAISE EXCEPTION 'La transacción ya está anulada.';
  END IF;

  IF v_trx.en_circulacion = 2 THEN
    RAISE EXCEPTION 'La transacción está conciliada y no se puede anular.';
  END IF;

  v_nota := btrim(p_comentario);
  IF v_nota IS NULL OR v_nota = '' THEN
    RAISE EXCEPTION 'El comentario es requerido.';
  END IF;

  IF char_length(v_nota) > 255 THEN
    v_nota := left(v_nota, 255);
  END IF;

  IF v_trx.comentario IS NULL OR btrim(v_trx.comentario) = '' THEN
    v_comentario := v_nota;
  ELSE
    v_comentario := btrim(v_trx.comentario) || ' ' || v_nota;
    IF char_length(v_comentario) > 255 THEN
      IF 255 - char_length(v_nota) - 1 > 0 THEN
        v_comentario := left(btrim(v_trx.comentario), 255 - char_length(v_nota) - 1) || ' ' || v_nota;
      ELSE
        v_comentario := v_nota;
      END IF;
    END IF;
  END IF;

  v_estado_antes := CASE v_trx.estado
    WHEN 1 THEN 'Operada'
    WHEN 2 THEN 'Anulada'
    ELSE v_trx.estado::text
  END;

  UPDATE cartera.t_transaccion_bancaria
     SET estado = 2,
         comentario = v_comentario,
         usuario_modifico = p_usuario,
         fecha_modifico = now()
   WHERE cuenta = p_cuenta
     AND empresa = p_empresa
     AND proyecto = p_proyecto
     AND cuenta_bancaria = p_cuenta_bancaria
     AND numero_transaccion = p_numero_transaccion
     AND fecha_modifico = p_fecha_modifico
  RETURNING * INTO v_despues;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  END IF;

  v_estado_despues := 'Anulada';

  INSERT INTO cartera.t_audit_log (
    tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
    usuario_id, usuario_email, usuario_nombre
  ) VALUES (
    't_transaccion_bancaria',
    'UPDATE',
    p_cuenta,
    jsonb_build_object(
      'empresa', v_trx.empresa,
      'proyecto', v_trx.proyecto,
      'cuenta_bancaria', v_trx.cuenta_bancaria,
      'numero_transaccion', v_trx.numero_transaccion
    ),
    jsonb_build_object('estado', v_estado_antes, 'comentario', v_trx.comentario),
    jsonb_build_object('estado', v_estado_despues, 'comentario', v_comentario),
    p_usuario,
    p_usuario_email,
    p_usuario_nombre
  );

  FOR v_recibo IN
    SELECT *
      FROM cartera.t_recibo_caja
     WHERE cuenta = p_cuenta
       AND empresa = p_empresa
       AND proyecto = p_proyecto
       AND transaccion_bancaria = p_numero_transaccion
       AND cuenta_deposito IN (p_cuenta_bancaria, 0)
     FOR UPDATE
  LOOP
    UPDATE cartera.t_recibo_caja
       SET cuenta_deposito = 0,
           transaccion_bancaria = NULL,
           modifico_usuario = p_usuario,
           modifico_fecha = now()
     WHERE cuenta = v_recibo.cuenta
       AND empresa = v_recibo.empresa
       AND proyecto = v_recibo.proyecto
       AND serie = v_recibo.serie
       AND numero = v_recibo.numero
    RETURNING * INTO v_recibo_despues;

    INSERT INTO cartera.t_audit_log (
      tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
      usuario_id, usuario_email, usuario_nombre
    ) VALUES (
      't_recibo_caja',
      'UPDATE',
      p_cuenta,
      jsonb_build_object(
        'empresa', v_recibo.empresa,
        'proyecto', v_recibo.proyecto,
        'serie', v_recibo.serie,
        'numero', v_recibo.numero
      ),
      jsonb_build_object(
        'cuenta_deposito', v_recibo.cuenta_deposito,
        'transaccion_bancaria', v_recibo.transaccion_bancaria,
        'boleta_deposito', v_trx.numero_documento
      ),
      jsonb_build_object(
        'cuenta_deposito', v_recibo_despues.cuenta_deposito,
        'transaccion_bancaria', v_recibo_despues.transaccion_bancaria,
        'boleta_deposito', NULL
      ),
      p_usuario,
      p_usuario_email,
      p_usuario_nombre
    );
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION cartera.fn_anular_transaccion_bancaria(
  varchar, integer, integer, integer, varchar, timestamptz, uuid, text, text, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION cartera.fn_anular_transaccion_bancaria(
  varchar, integer, integer, integer, varchar, timestamptz, uuid, text, text, text
) TO service_role;
