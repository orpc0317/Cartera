-- Intento de inicio de sesión.
-- Copiar completo en el SQL Editor de Supabase y ejecutarlo.
-- La función es todo o nada: si un paso falla, no queda el intento, ni la purga, ni la alerta.
-- La acción llama a cartera.fn_registrar_intento_login con service_role.
-- El login ya no hace INSERT ni DELETE desde la aplicación.
--
--   1. Graba el intento (exitoso o fallido).
--   2. Borra intentos con más de 7 días.
--   3. Si el intento falló y el conteo de los últimos 60 minutos llega a 10, 20, 30…,
--      graba SECURITY_ALERT en t_audit_log. Lo hace por correo y, si la IP es válida,
--      también por IP.
--
-- El conteo del bloqueo (5 fallos en 15 minutos) sigue siendo una lectura y ocurre
-- antes de autenticar. No entra en esta función.
-- La acción normaliza la IP con ipDeLockout y manda p_contar_ip solo cuando es válida.
-- Volver a ejecutar este script reemplaza la función.

CREATE OR REPLACE FUNCTION cartera.fn_registrar_intento_login(
  p_email text,
  p_ip text,
  p_exitoso boolean,
  p_contar_ip boolean
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'pg_catalog', 'cartera'
AS $function$
declare
  c_umbral constant integer := 10;
  c_ventana constant interval := interval '60 minutes';
  c_retencion constant interval := interval '7 days';
  v_email text;
  v_ip text;
  v_contar_ip boolean;
  v_ahora timestamptz := now();
  v_desde timestamptz;
  v_fallos integer;
  v_alertas jsonb := '[]'::jsonb;
begin
  if p_exitoso is null then
    return jsonb_build_object('ok', false, 'error', 'El resultado del intento es requerido.');
  end if;

  v_email := btrim(p_email);
  if v_email is null then
    return jsonb_build_object('ok', false, 'error', 'El correo es requerido.');
  end if;

  v_ip := coalesce(p_ip, '');
  v_contar_ip := coalesce(p_contar_ip, false);
  v_desde := v_ahora - c_ventana;

  perform pg_advisory_xact_lock(hashtext('fn_registrar_intento_login:email:' || v_email));
  if not p_exitoso and v_contar_ip then
    perform pg_advisory_xact_lock(hashtext('fn_registrar_intento_login:ip:' || v_ip));
  end if;

  insert into cartera.t_login_attempt (email, ip, exitoso, fecha)
  values (v_email, v_ip, p_exitoso, v_ahora);

  delete from cartera.t_login_attempt
   where fecha < v_ahora - c_retencion;

  if not p_exitoso then
    select count(*)::integer into v_fallos
      from cartera.t_login_attempt
     where email = v_email
       and exitoso = false
       and fecha >= v_desde;

    if v_fallos >= c_umbral and v_fallos % c_umbral = 0 then
      insert into cartera.t_audit_log (
        tabla, operacion, cuenta, registro_id, datos_antes, datos_despues, usuario_email
      ) values (
        'auth', 'SECURITY_ALERT', null,
        jsonb_build_object('email', v_email),
        null,
        jsonb_build_object('ip', v_ip, 'intentos_en_ventana', v_fallos),
        v_email
      );
      v_alertas := v_alertas || jsonb_build_array(
        jsonb_build_object('columna', 'email', 'intentos', v_fallos)
      );
    end if;

    if v_contar_ip then
      select count(*)::integer into v_fallos
        from cartera.t_login_attempt
       where ip = v_ip
         and exitoso = false
         and fecha >= v_desde;

      if v_fallos >= c_umbral and v_fallos % c_umbral = 0 then
        insert into cartera.t_audit_log (
          tabla, operacion, cuenta, registro_id, datos_antes, datos_despues, usuario_email
        ) values (
          'auth', 'SECURITY_ALERT', null,
          jsonb_build_object('ip', v_ip),
          null,
          jsonb_build_object('ip', v_ip, 'intentos_en_ventana', v_fallos),
          v_email
        );
        v_alertas := v_alertas || jsonb_build_array(
          jsonb_build_object('columna', 'ip', 'intentos', v_fallos)
        );
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'ventana_minutos', (extract(epoch from c_ventana) / 60)::integer,
    'alertas', v_alertas
  );
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$function$;

REVOKE EXECUTE ON FUNCTION cartera.fn_registrar_intento_login(text, text, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cartera.fn_registrar_intento_login(text, text, boolean, boolean) TO service_role;
