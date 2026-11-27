-- Pruebas de la migración 002 (mundos en línea gestionados por el servidor).
\set ON_ERROR_STOP on
set client_min_messages = warning;

insert into auth.users (id, email, raw_user_meta_data) values
  ('44444444-4444-4444-4444-444444444444', 'dani@example.com', '{"username":"dani_mp"}');

-- el servidor (sin RLS) crea un mundo en línea con contraseña
insert into public.worlds (id, owner, name, settings) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '44444444-4444-4444-4444-444444444444', 'Barrio en línea', '{"online":true,"code":"ABCD-2345","hasPassword":true}');
insert into public.world_secrets (world_id, password_hash) values ('bbbbbbbb-0000-0000-0000-000000000001', 'sal:hash');

-- el código de invitación es único
do $$ begin
  begin
    insert into public.worlds (owner, name, settings) values ('44444444-4444-4444-4444-444444444444', 'Copia', '{"online":true,"code":"ABCD-2345"}');
    raise exception 'FALLO: código repetido';
  exception when unique_violation then null;
  end;
end $$;

set role authenticated;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$ begin
  assert (select count(*) from public.worlds where id = 'bbbbbbbb-0000-0000-0000-000000000001') = 1, 'el dueño ve su mundo en línea';
end $$;
-- el cliente no puede modificar un mundo en línea (sólo el servidor)
update public.worlds set name = 'cambiado' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
-- ni crear uno en línea por su cuenta
do $$ begin
  begin
    insert into public.worlds (owner, name, settings) values ('44444444-4444-4444-4444-444444444444', 'Falso', '{"online":true,"code":"ZZZZ-9999"}');
    raise exception 'FALLO: un cliente creó un mundo en línea';
  exception when insufficient_privilege then null;
  end;
end $$;
-- ni leer la contraseña
do $$ begin
  begin
    perform count(*) from public.world_secrets;
    raise exception 'FALLO: un cliente leyó las contraseñas';
  exception when insufficient_privilege then null;
  end;
end $$;
-- los mundos normales sí los puede crear y editar
insert into public.worlds (owner, name) values ('44444444-4444-4444-4444-444444444444', 'Local');
update public.worlds set name = 'Local 2' where name = 'Local';
reset role;
do $$ begin
  assert (select name from public.worlds where id = 'bbbbbbbb-0000-0000-0000-000000000001') = 'Barrio en línea', 'el mundo en línea no cambió';
  assert (select count(*) from public.worlds where name = 'Local 2') = 1, 'el mundo local sí se editó';
end $$;
select 'OK: pruebas del multijugador pasaron' as resultado;
