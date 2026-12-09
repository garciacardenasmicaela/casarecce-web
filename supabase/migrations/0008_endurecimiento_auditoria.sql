-- 0008 · Endurecimiento tras la auditoría. Es seguro ejecutarla más de una vez.
--   1) es_admin() exige un usuario con email CONFIRMADO ingresado por email (no por Google/Facebook/Apple).
--   2) permitir_intento() deja de confiar en la primera IP de X-Forwarded-For (la puede inventar el cliente).
--   3) ajustar_stock(): suma/resta stock en una sola operación atómica (antes: leer + escribir = pisaba cambios).
--   4) registrar_pedido(): valida coherencia de importes y tamaño del pedido.
--   5) Índices y restricciones que faltaban.

-- ---------- 1) es_admin ----------
-- Antes alcanzaba con que el email del token coincidiera con la tabla `admins`. Un proveedor social que entregue
-- un email sin verificar permitiría a un cliente hacerse pasar por un dueño. Ahora se mira auth.users.
create or replace function es_admin() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1
      from admins a
      join auth.users u on lower(u.email) = lower(a.email)
     where u.id = auth.uid()
       and u.email_confirmed_at is not null
       and coalesce(auth.jwt() -> 'app_metadata' ->> 'provider', 'email') = 'email'
  );
$$;
grant execute on function es_admin() to anon, authenticated;

-- ---------- 2) límite de intentos ----------
create or replace function permitir_intento(p_accion text, p_max int, p_segundos int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  -- cf-connecting-ip lo fija Cloudflare (no se puede falsificar); x-forwarded-for solo como último recurso
  v_ip text := coalesce(
    nullif(trim(coalesce(v_headers ->> 'cf-connecting-ip', '')), ''),
    nullif(trim(coalesce(v_headers ->> 'x-real-ip', '')), ''),
    nullif(trim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), '')
  );
  v_clave text;
  v_n int;
begin
  if v_ip is null then return true; end if;
  v_clave := p_accion || ':' || v_ip;

  insert into limite_intentos (clave, ventana_inicio, intentos) values (v_clave, now(), 1)
  on conflict (clave) do update set
    intentos = case when limite_intentos.ventana_inicio < now() - make_interval(secs => p_segundos)
                    then 1 else limite_intentos.intentos + 1 end,
    ventana_inicio = case when limite_intentos.ventana_inicio < now() - make_interval(secs => p_segundos)
                          then now() else limite_intentos.ventana_inicio end
  returning intentos into v_n;

  if random() < 0.02 then delete from limite_intentos where ventana_inicio < now() - interval '1 day'; end if;
  return v_n <= p_max;
end $$;
revoke all on function permitir_intento(text, int, int) from public;

-- ---------- 3) stock atómico ----------
-- security invoker (por defecto): corre con los permisos de quien llama, así que la RLS de `productos` (solo admin) aplica.
create or replace function ajustar_stock(p_id uuid, p_delta int) returns int
language sql set search_path = public as $$
  update productos
     set stock = greatest(0, least(99999, stock + p_delta))
   where id = p_id
  returning stock;
$$;
revoke all on function ajustar_stock(uuid, int) from public;
grant execute on function ajustar_stock(uuid, int) to authenticated;

-- ---------- 4) registrar_pedido: importes coherentes ----------
create or replace function registrar_pedido(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_nombre text := left(trim(coalesce(p ->> 'nombre', '')), 120);
  v_wa text := left(trim(coalesce(p ->> 'whatsapp', '')), 40);
  v_wa_digitos text := regexp_replace(v_wa, '\D', '', 'g');
  v_email text := nullif(lower(left(trim(coalesce(p ->> 'email', '')), 200)), '');
  v_items jsonb := p -> 'items';
  v_total numeric;
  v_subtotal numeric;
  v_descuento numeric;
  v_cliente clientes%rowtype;
begin
  if not permitir_intento('pedido', 10, 600) then return jsonb_build_object('ok', false, 'motivo', 'demasiados_intentos'); end if;

  begin
    v_total := coalesce((p ->> 'total')::numeric, 0);
    v_subtotal := coalesce((p ->> 'subtotal')::numeric, v_total);
    v_descuento := coalesce((p ->> 'descuento')::numeric, 0);
  exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
  end;

  if v_nombre = '' or length(v_wa_digitos) < 8 then return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos'); end if;
  if jsonb_typeof(v_items) is distinct from 'array' or jsonb_array_length(v_items) not between 1 and 60
     or pg_column_size(v_items) > 20000 then
    return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
  end if;
  if v_total <= 0 or v_total > 10000000 or v_descuento < 0 or v_subtotal < v_total
     or abs((v_subtotal - v_descuento) - v_total) > 1 then
    return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
  end if;

  select * into v_cliente from clientes
   where (v_email is not null and lower(email) = v_email)
      or regexp_replace(coalesce(whatsapp, ''), '\D', '', 'g') = v_wa_digitos
   limit 1;
  if found then
    if v_cliente.whatsapp is null then
      begin
        update clientes set whatsapp = v_wa where id = v_cliente.id;
      exception when unique_violation then null;
      end;
    end if;
  else
    begin
      insert into clientes (nombre, whatsapp, email) values (v_nombre, v_wa, v_email) returning * into v_cliente;
    exception when unique_violation then v_cliente.id := null;
    end;
  end if;

  insert into pedidos (numero, cliente_id, nombre, whatsapp, email, items, subtotal, descuento, total,
                       codigo_descuento, cuando, entrega, pago, notas)
  values (left(coalesce(p ->> 'numero', ''), 20), v_cliente.id, v_nombre, v_wa, v_email, v_items,
          v_subtotal, v_descuento, v_total,
          nullif(left(coalesce(p ->> 'codigo_descuento', ''), 12), ''), left(coalesce(p ->> 'cuando', ''), 120),
          left(coalesce(p ->> 'entrega', ''), 60), left(coalesce(p ->> 'pago', ''), 60),
          nullif(left(coalesce(p ->> 'notas', ''), 500), ''));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function registrar_pedido(jsonb) from public;
grant execute on function registrar_pedido(jsonb) to anon, authenticated;

-- ---------- 5) índices / restricciones ----------
create index if not exists pedidos_estado_idx on pedidos (estado, created_at desc);
create index if not exists pedidos_cliente_idx on pedidos (cliente_id);
create index if not exists productos_categoria_idx on productos (categoria);
alter table productos drop constraint if exists productos_stock_max;
alter table productos add constraint productos_stock_max check (stock <= 99999);

-- ---------- 6) Permisos: Supabase da EXECUTE a anon por defecto en funciones nuevas ----------
revoke execute on function permitir_intento(text, int, int) from anon, authenticated; -- solo la usan las otras funciones
revoke execute on function ajustar_stock(uuid, int) from anon;                          -- solo admins autenticados
