-- ════════════════════════════════════════════════════════════════════
-- Vida Extraña · Fase 3: cuentas, personajes y guardado persistente
-- Ejecutar en Supabase → SQL Editor (o con `supabase db push`).
-- Seguridad por filas (RLS): cada jugador sólo accede a sus datos y a los
-- mundos de los que es miembro. Nada de esto requiere la clave de servicio.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists citext;

-- ───────────────────────── Perfiles ─────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username citext not null unique,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint username_format check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  constraint display_name_len check (char_length(display_name) <= 40)
);

-- ───────────────────────── Personajes ─────────────────────────
create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  slot smallint not null default 0,
  appearance jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint one_slot_per_owner unique (owner, slot),
  constraint slot_range check (slot between 0 and 4),
  constraint appearance_is_object check (jsonb_typeof(appearance) = 'object'),
  constraint appearance_size check (pg_column_size(appearance) < 16384)
);

-- ───────────────────────── Mundos ─────────────────────────
create table if not exists public.worlds (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  -- Ajustes multijugador (se usan en la fase 2): código, máximo de jugadores, permisos…
  settings jsonb not null default '{}'::jsonb,
  -- Estado del mundo: hora, clima, relaciones con vecinos…
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_played timestamptz not null default now(),
  constraint world_name_len check (char_length(name) between 1 and 40),
  constraint state_size check (pg_column_size(state) < 262144),
  constraint settings_size check (pg_column_size(settings) < 16384)
);
create index if not exists worlds_owner_idx on public.worlds (owner);

-- Miembros de un mundo y su rol (owner / admin / member)
create table if not exists public.world_members (
  world_id uuid not null references public.worlds (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (world_id, user_id),
  constraint role_valid check (role in ('owner', 'admin', 'member'))
);
create index if not exists world_members_user_idx on public.world_members (user_id);

-- Estado de cada jugador dentro de un mundo (posición, dirección…)
create table if not exists public.world_players (
  world_id uuid not null references public.worlds (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (world_id, user_id),
  constraint player_state_size check (pg_column_size(state) < 16384)
);

-- ───────────────────────── Armario ─────────────────────────
-- Prendas compradas. El cliente sólo puede LEER: las compras las registrará el
-- servidor (fase 6) con la clave de servicio, para impedir trampas.
create table if not exists public.wardrobe (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null,
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id),
  constraint item_format check (item_id ~ '^[a-z]+:[a-z]+$')
);

-- ───────────────────────── Funciones auxiliares ─────────────────────────
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
drop trigger if exists characters_touch on public.characters;
create trigger characters_touch before update on public.characters for each row execute function public.touch_updated_at();
drop trigger if exists worlds_touch on public.worlds;
create trigger worlds_touch before update on public.worlds for each row execute function public.touch_updated_at();
drop trigger if exists world_players_touch on public.world_players;
create trigger world_players_touch before update on public.world_players for each row execute function public.touch_updated_at();

-- ¿El usuario actual es miembro (con alguno de los roles) del mundo?
create or replace function public.is_world_member(w uuid, roles text[] default array['owner', 'admin', 'member'])
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.world_members m
    where m.world_id = w and m.user_id = auth.uid() and m.role = any (roles)
  );
$$;

-- Al crear un mundo, su dueño entra automáticamente como miembro "owner".
create or replace function public.add_world_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.world_members (world_id, user_id, role) values (new.id, new.owner, 'owner')
  on conflict (world_id, user_id) do update set role = 'owner';
  return new;
end $$;
drop trigger if exists worlds_add_owner on public.worlds;
create trigger worlds_add_owner after insert on public.worlds for each row execute function public.add_world_owner();

-- El dueño de un mundo no puede cambiarse desde el cliente.
create or replace function public.lock_world_owner() returns trigger
language plpgsql as $$
begin
  if new.owner <> old.owner then
    raise exception 'No se puede cambiar el dueño de un mundo';
  end if;
  return new;
end $$;
drop trigger if exists worlds_lock_owner on public.worlds;
create trigger worlds_lock_owner before update on public.worlds for each row execute function public.lock_world_owner();

-- Al registrarse, crear el perfil con el nombre de usuario elegido.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  wanted text := coalesce(new.raw_user_meta_data ->> 'username', '');
  final text;
begin
  if wanted !~ '^[A-Za-z0-9_]{3,20}$' then
    wanted := 'jugador_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  final := wanted;
  -- si el nombre ya existe, añadir un sufijo
  while exists (select 1 from public.profiles where username = final) loop
    final := left(wanted, 15) || '_' || substr(md5(random()::text), 1, 4);
  end loop;
  insert into public.profiles (id, username, display_name)
  values (new.id, final, coalesce(new.raw_user_meta_data ->> 'display_name', final));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Comprobar si un nombre de usuario está libre (antes de registrarse).
create or replace function public.username_available(name text) returns boolean
language sql stable security definer set search_path = public as $$
  select name ~ '^[A-Za-z0-9_]{3,20}$' and not exists (select 1 from public.profiles where username = name);
$$;
grant execute on function public.username_available(text) to anon, authenticated;

-- ───────────────────────── Seguridad por filas ─────────────────────────
alter table public.profiles enable row level security;
alter table public.characters enable row level security;
alter table public.worlds enable row level security;
alter table public.world_members enable row level security;
alter table public.world_players enable row level security;
alter table public.wardrobe enable row level security;

-- Perfiles: cualquiera con sesión puede ver nombres (para invitar amigos);
-- sólo el dueño modifica el suyo. El alta la hace el disparador.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (true);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Personajes: sólo los propios.
drop policy if exists characters_own on public.characters;
create policy characters_own on public.characters for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

-- Mundos: leen los miembros; crea cualquiera para sí mismo; editan dueño y administradores; borra el dueño.
drop policy if exists worlds_read on public.worlds;
create policy worlds_read on public.worlds for select to authenticated using (owner = auth.uid() or public.is_world_member(id));
drop policy if exists worlds_insert on public.worlds;
create policy worlds_insert on public.worlds for insert to authenticated with check (owner = auth.uid());
drop policy if exists worlds_update on public.worlds;
create policy worlds_update on public.worlds for update to authenticated using (public.is_world_member(id, array['owner', 'admin'])) with check (public.is_world_member(id, array['owner', 'admin']));
drop policy if exists worlds_delete on public.worlds;
create policy worlds_delete on public.worlds for delete to authenticated using (owner = auth.uid());

-- Miembros: se ven entre ellos; el dueño gestiona la lista (en la fase 2 las
-- invitaciones por código pasarán por el servidor).
drop policy if exists members_read on public.world_members;
create policy members_read on public.world_members for select to authenticated using (user_id = auth.uid() or public.is_world_member(world_id));
drop policy if exists members_manage on public.world_members;
create policy members_manage on public.world_members for all to authenticated
  using (public.is_world_member(world_id, array['owner']) and role <> 'owner')
  with check (public.is_world_member(world_id, array['owner']) and role <> 'owner');
drop policy if exists members_leave on public.world_members;
create policy members_leave on public.world_members for delete to authenticated using (user_id = auth.uid() and role <> 'owner');

-- Estado del jugador en un mundo: cada uno el suyo, si es miembro.
drop policy if exists players_read on public.world_players;
create policy players_read on public.world_players for select to authenticated using (public.is_world_member(world_id));
drop policy if exists players_write on public.world_players;
create policy players_write on public.world_players for all to authenticated
  using (user_id = auth.uid() and public.is_world_member(world_id))
  with check (user_id = auth.uid() and public.is_world_member(world_id));

-- Armario: sólo lectura propia.
drop policy if exists wardrobe_read on public.wardrobe;
create policy wardrobe_read on public.wardrobe for select to authenticated using (user_id = auth.uid());

grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.characters, public.worlds, public.world_members, public.world_players to authenticated;
grant select on public.wardrobe to authenticated;
