-- Vida Extraña · Multijugador: mundos en línea gestionados por el servidor.
--
-- Un mundo en línea lleva settings.online = true y un código de invitación
-- (settings.code). Sólo el servidor (clave de servicio) los crea y modifica;
-- los jugadores pueden leerlos si son miembros (políticas de 001).
-- Se puede ejecutar varias veces sin errores.

-- Estado personal de cada jugador en un mundo: necesidades, inventario,
-- carrera, economía y relaciones (más grande que en la fase 3).
alter table public.world_players drop constraint if exists player_state_size;
alter table public.world_players add constraint player_state_size check (pg_column_size(state) < 262144);

-- Códigos de invitación únicos.
create unique index if not exists worlds_code_idx on public.worlds ((settings ->> 'code')) where (settings ? 'code');

-- Los clientes no pueden crear ni modificar mundos en línea (lo hace el servidor).
drop policy if exists worlds_insert on public.worlds;
create policy worlds_insert on public.worlds for insert to authenticated
  with check (owner = auth.uid() and coalesce((settings ->> 'online')::boolean, false) = false);

drop policy if exists worlds_update on public.worlds;
create policy worlds_update on public.worlds for update to authenticated
  using (public.is_world_member(id, array['owner', 'admin']) and coalesce((settings ->> 'online')::boolean, false) = false)
  with check (public.is_world_member(id, array['owner', 'admin']) and coalesce((settings ->> 'online')::boolean, false) = false);

-- Las contraseñas de los mundos nunca deben llegar a los clientes: se guardan
-- en una tabla aparte que sólo puede leer el servidor.
create table if not exists public.world_secrets (
  world_id uuid primary key references public.worlds (id) on delete cascade,
  password_hash text
);
alter table public.world_secrets enable row level security;
-- sin políticas: ningún cliente puede leerla ni escribirla (la clave de servicio ignora RLS)
