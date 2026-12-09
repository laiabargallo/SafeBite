-- SafeBite · esquema de la base de datos (Supabase / PostgreSQL)
-- Pégalo entero en Supabase → SQL Editor → Run.

create table if not exists public.places (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  city        text not null default '' check (char_length(city) <= 80),
  address     text not null default '' check (char_length(address) <= 200),
  cuisine     text not null default '' check (char_length(cuisine) <= 60),
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  level       smallint not null check (level in (1, 2, 3)),
  notes       text not null default '' check (char_length(notes) <= 500),
  source_url  text check (source_url is null or source_url ~ '^https?://'),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  verified    boolean not null default false
);

alter table public.places enable row level security;

-- Cualquiera (sin cuenta) puede ver los locales aprobados.
create policy "ver aprobados" on public.places
  for select using (status = 'approved');

-- Cada usuario puede ver también los suyos (aunque estén pendientes).
create policy "ver los propios" on public.places
  for select to authenticated using (user_id = auth.uid());

-- Un usuario con cuenta solo puede proponer locales a su nombre,
-- siempre como pendientes y nunca verificados.
create policy "proponer" on public.places
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and verified = false);

-- Aprobar, rechazar o verificar se hace desde el panel de Supabase (Table Editor),
-- que usa un rol con permisos de administrador. Los usuarios no pueden modificar nada.

-- Permisos de acceso a la tabla (Supabase ya no los concede automáticamente).
-- Las políticas de arriba (RLS) siguen decidiendo QUÉ filas puede ver o crear cada uno.
grant select on public.places to anon, authenticated;
grant insert on public.places to authenticated;
-- Nadie con la clave pública puede modificar ni borrar: no se concede update ni delete.

-- ====================================================================
-- PANEL DE MODERACIÓN (solo para la persona administradora)
-- Sustituye TU_EMAIL por el correo con el que entras en SafeBite y ejecuta este bloque.
-- ====================================================================
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = lower('TU_EMAIL');
$$;
grant execute on function public.is_admin() to anon, authenticated;

create policy "admin ve todo" on public.places
  for select to authenticated using (public.is_admin());
create policy "admin modifica" on public.places
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin borra" on public.places
  for delete to authenticated using (public.is_admin());

-- Los permisos de tabla se conceden a "authenticated", pero las políticas de arriba
-- solo dejan actuar a la administradora: cualquier otro usuario es rechazado por RLS.
grant update, delete on public.places to authenticated;
