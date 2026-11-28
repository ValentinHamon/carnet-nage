-- Carnet de nage : droits du rôle de service (28/11/2026)
-- Utilisé seulement par les scripts du Mac (scripts/, analyse/), avec la clé secrète de .env.
-- Ce rôle contourne RLS : sa clé ne va jamais dans l'app ni dans git.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.seances, public.pb to service_role;
