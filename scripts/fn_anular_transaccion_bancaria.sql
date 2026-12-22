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
  v_fecha_modifico timestamptz;
  v_estado smallint;
  v_en_circulacion smallint;
  v_comentario_previo varchar(255);
  v_numero_documento varchar(15);
  v_estado_antes text;
  v_estado_despues text;
  v_nota text;
  v_comentario text;
  v_serie varchar;
  v_numero bigint;
  v_secuencia timestamptz;
  v_cuenta_deposito integer;
  v_transaccion_bancaria varchar;
  v_cuenta_deposito_despues integer;
  v_transaccion_bancaria_despues varchar;
BEGIN
  SELECT fecha_modifico, estado, en_circulacion, comentario, numero_documento
    INTO v_fecha_modifico, v_estado, v_en_circulacion, v_comentario_previo, v_numero_documento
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

  IF p_fecha_modifico IS NULL OR v_fecha_modifico IS DISTINCT FROM p_fecha_modifico THEN
    RAISE EXCEPTION 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.';
  END IF;

  IF v_estado = 2 THEN
    RAISE EXCEPTION 'La transacción ya está anulada.';
  END IF;

  IF v_en_circulacion = 2 THEN
    RAISE EXCEPTION 'La transacción está conciliada y no se puede anular.';
  END IF;

  v_nota := btrim(p_comentario);
  IF v_nota IS NULL OR v_nota = '' THEN
    RAISE EXCEPTION 'El comentario es requerido.';
  END IF;

  IF char_length(v_nota) > 255 THEN
    v_nota := left(v_nota, 255);
  END IF;

  IF v_comentario_previo IS NULL OR btrim(v_comentario_previo) = '' THEN
    v_comentario := v_nota;
  ELSE
    v_comentario := btrim(v_comentario_previo) || ';' || v_nota;
    IF char_length(v_comentario) > 255 THEN
      IF 255 - char_length(v_nota) - 1 > 0 THEN
        v_comentario := left(btrim(v_comentario_previo), 255 - char_length(v_nota) - 1) || ';' || v_nota;
      ELSE
        v_comentario := v_nota;
      END IF;
    END IF;
  END IF;

  v_estado_antes := CASE v_estado
    WHEN 1 THEN 'Operada'
    WHEN 2 THEN 'Anulada'
    ELSE v_estado::text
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
     AND fecha_modifico = p_fecha_modifico;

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
      'empresa', p_empresa,
      'proyecto', p_proyecto,
      'cuenta_bancaria', p_cuenta_bancaria,
      'numero_transaccion', p_numero_transaccion
    ),
    jsonb_build_object('estado', v_estado_antes, 'comentario', v_comentario_previo),
    jsonb_build_object('estado', v_estado_despues, 'comentario', v_comentario),
    p_usuario,
    p_usuario_email,
    p_usuario_nombre
  );

  FOR v_serie, v_numero, v_cuenta_deposito, v_transaccion_bancaria, v_secuencia IN
    SELECT serie, numero, cuenta_deposito, transaccion_bancaria, secuencia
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
     WHERE cuenta = p_cuenta
       AND empresa = p_empresa
       AND proyecto = p_proyecto
       AND serie = v_serie
       AND numero = v_numero
    RETURNING cuenta_deposito, transaccion_bancaria
      INTO v_cuenta_deposito_despues, v_transaccion_bancaria_despues;

    INSERT INTO cartera.t_audit_log (
      tabla, operacion, cuenta, registro_id, datos_antes, datos_despues,
      usuario_id, usuario_email, usuario_nombre
    ) VALUES (
      't_recibo_caja',
      'UPDATE',
      p_cuenta,
      jsonb_build_object(
        'empresa', p_empresa,
        'proyecto', p_proyecto,
        'serie', v_serie,
        'numero', v_numero,
        'secuencia', v_secuencia
      ),
      jsonb_build_object(
        'cuenta_deposito', v_cuenta_deposito,
        'transaccion_bancaria', v_transaccion_bancaria,
        'boleta_deposito', v_numero_documento
      ),
      jsonb_build_object(
        'cuenta_deposito', v_cuenta_deposito_despues,
        'transaccion_bancaria', v_transaccion_bancaria_despues,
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
