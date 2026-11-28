-- Carnet de nage : droits d'accès (28/11/2026)
-- Ce projet Supabase n'expose pas automatiquement les nouvelles tables à l'API.
-- On donne les droits au seul rôle « authenticated » ; RLS limite ensuite chaque ligne à son propriétaire.
-- Le rôle « anon » (non connecté) n'a aucun droit.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.seances, public.pb to authenticated;
revoke all on public.seances, public.pb from anon;
