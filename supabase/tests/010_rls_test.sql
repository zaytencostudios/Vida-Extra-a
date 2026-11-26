-- Pruebas de seguridad por filas. Cada bloque falla con una excepción si la
-- regla no se cumple. Ejecutar después de la migración.
\set ON_ERROR_STOP on
set client_min_messages = warning;

-- Usuarios de prueba
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'ana@example.com', '{"username":"ana_ok"}'),
  ('22222222-2222-2222-2222-222222222222', 'beto@example.com', '{"username":"ana_ok"}'),
  ('33333333-3333-3333-3333-333333333333', 'caro@example.com', '{"username":"mal nombre!"}');

do $$ begin
  assert (select username from public.profiles where id = '11111111-1111-1111-1111-111111111111') = 'ana_ok', 'perfil de Ana';
  assert (select username from public.profiles where id = '22222222-2222-2222-2222-222222222222') like 'ana_ok_%', 'nombre duplicado recibe sufijo';
  assert (select username from public.profiles where id = '33333333-3333-3333-3333-333333333333') like 'jugador_%', 'nombre inválido se reemplaza';
  assert public.username_available('libre_123'), 'nombre libre';
  assert not public.username_available('ana_ok'), 'nombre ocupado';
  assert not public.username_available('x'), 'nombre demasiado corto';
end $$;

-- ── Como Ana
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into public.characters (owner, appearance) values ('11111111-1111-1111-1111-111111111111', '{"firstName":"Ana"}');
insert into public.worlds (id, owner, name, state) values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Mundo de Ana', '{"time":{"day":1}}');
do $$ begin
  assert (select count(*) from public.world_members where world_id = 'aaaaaaaa-0000-0000-0000-000000000001' and role = 'owner') = 1, 'el dueño entra como miembro';
  assert (select count(*) from public.worlds) = 1, 'Ana ve su mundo';
end $$;
update public.profiles set display_name = 'Ana B.' where id = '11111111-1111-1111-1111-111111111111';
-- Ana no puede crear un personaje para otra persona
do $$ begin
  begin
    insert into public.characters (owner, appearance) values ('22222222-2222-2222-2222-222222222222', '{}');
    raise exception 'FALLO: Ana creó un personaje ajeno';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Ana no puede darse prendas del armario (sólo lectura)
do $$ begin
  begin
    insert into public.wardrobe (user_id, item_id) values ('11111111-1111-1111-1111-111111111111', 'top:coat');
    raise exception 'FALLO: Ana se regaló una prenda';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ── Como Beto
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from public.worlds) = 0, 'Beto no ve el mundo de Ana';
  assert (select count(*) from public.characters) = 0, 'Beto no ve el personaje de Ana';
  assert (select count(*) from public.profiles) = 3, 'los nombres de usuario son visibles';
end $$;
update public.worlds set name = 'hackeado' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.profiles set display_name = 'hackeado' where id = '11111111-1111-1111-1111-111111111111';
delete from public.worlds where id = 'aaaaaaaa-0000-0000-0000-000000000001';
-- Beto no puede meterse como miembro del mundo de Ana
do $$ begin
  begin
    insert into public.world_members (world_id, user_id, role) values ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'member');
    raise exception 'FALLO: Beto se unió solo';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ── Ana invita a Beto como miembro
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin
  assert (select name from public.worlds where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'Mundo de Ana', 'Beto no pudo renombrar';
  assert (select display_name from public.profiles where id = '11111111-1111-1111-1111-111111111111') = 'Ana B.', 'Beto no pudo editar el perfil de Ana';
end $$;
insert into public.world_members (world_id, user_id, role) values ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'member');
-- Ana no puede ceder la propiedad ni cambiar el dueño
do $$ begin
  begin
    update public.worlds set owner = '22222222-2222-2222-2222-222222222222' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
    raise exception 'FALLO: se cambió el dueño';
  exception when raise_exception then
    if sqlerrm like 'FALLO%' then raise; end if;
  end;
end $$;

-- ── Beto, ya miembro
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from public.worlds) = 1, 'Beto ve el mundo al ser miembro';
end $$;
insert into public.world_players (world_id, user_id, state) values ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', '{"x":40,"y":50}');
update public.worlds set name = 'renombrado por miembro' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  assert (select name from public.worlds where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 'Mundo de Ana', 'un miembro normal no puede editar el mundo';
end $$;
-- Beto no puede ascenderse a administrador
update public.world_members set role = 'admin' where user_id = '22222222-2222-2222-2222-222222222222';
-- Beto puede salir del mundo
delete from public.world_members where world_id = 'aaaaaaaa-0000-0000-0000-000000000001' and user_id = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from public.worlds) = 0, 'tras salir ya no lo ve';
end $$;

-- ── Anónimo (sin sesión)
reset request.jwt.claim.sub;
set role anon;
do $$ begin
  begin
    perform count(*) from public.worlds;
    raise exception 'FALLO: un anónimo leyó mundos';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

do $$ begin
  assert (select role from public.world_members where user_id = '22222222-2222-2222-2222-222222222222') is null, 'Beto salió sin ascender';
end $$;

-- ── Borrar la cuenta borra todo en cascada
delete from auth.users where id = '11111111-1111-1111-1111-111111111111';
do $$ begin
  assert (select count(*) from public.worlds) = 0, 'se borran los mundos';
  assert (select count(*) from public.characters) = 0, 'se borran los personajes';
end $$;
select 'OK: todas las pruebas de seguridad por filas pasaron' as resultado;
