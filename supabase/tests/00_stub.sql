-- Mínimo de Supabase para probar en local (solo pruebas).
create role anon nologin; create role authenticated nologin; create role service_role nologin;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
create extension if not exists pgcrypto;
insert into auth.users values
 ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local'),
 ('00000000-0000-0000-0000-0000000000b1', 'ana@test.local'),
 ('00000000-0000-0000-0000-0000000000b2', 'bea@test.local');
