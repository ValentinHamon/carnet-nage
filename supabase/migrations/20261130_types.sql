-- Carnet de nage : séances types (30/11/2026)
-- Les séances que Valentin colle depuis sa note, proposées dans « Reprendre une séance ».
-- Indépendantes des séances faites : en supprimer une ne touche aucune séance.
-- À exécuter tel quel dans Supabase > SQL Editor. Ne modifie ni seances ni pb.
-- Unités : dist en mètres (même pour course et vélo).

create table public.types (
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  id       text not null,
  nom      text not null check (length(trim(nom)) > 0),
  sport    text not null check (sport in ('Natation','Course','Vélo','Force','Autre')),
  dist     numeric check (dist >= 0),
  titre    text,           -- le détail collé depuis la note (échauffement, séries, retour au calme)
  extra    jsonb,          -- tout champ non prévu par ce schéma, pour ne jamais rien perdre
  created  timestamptz not null default now(),
  updated  timestamptz not null default now(),
  deleted  boolean not null default false,   -- suppression douce, comme seances et pb
  primary key (user_id, id)
);

create trigger types_updated before update on public.types
  for each row execute function public.toucher_updated();

-- RLS : chaque ligne à son propriétaire
alter table public.types enable row level security;
create policy types_proprietaire on public.types for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Droits explicites (ce projet n'expose pas les nouvelles tables automatiquement)
grant select, insert, update, delete on public.types to authenticated;
grant select, insert, update, delete on public.types to service_role;
revoke all on public.types from anon;

-- Temps réel (iPhone <-> Mac)
alter publication supabase_realtime add table public.types;
