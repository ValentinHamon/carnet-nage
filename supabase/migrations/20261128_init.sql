-- Carnet de nage : schéma initial (28/11/2026)
-- Unités : dist en mètres (même pour course et vélo), duree / transitions / temps en secondes.
-- À exécuter tel quel dans Supabase > SQL Editor. Ne pas modifier le schéma à la main ailleurs.

-- ---------------------------------------------------------------- séances
create table public.seances (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  id          text not null,
  date        date not null,
  sport       text not null check (sport in ('Natation','Course','Vélo','Force','Autre','Multi')),
  dist        numeric check (dist >= 0),
  duree       integer check (duree >= 0),
  effort      smallint check (effort between 1 and 10),
  nom         text,
  titre       text,
  note        text,
  segments    jsonb,          -- Multi : [{sport, dist, duree}]
  transitions integer check (transitions >= 0),
  preset      text,           -- Multi : Triathlon, Duathlon, Aquathlon
  source      text not null default 'manuel' check (source in ('manuel','montre')),
  ext_id      text,           -- identifiant de l'entraînement dans Santé (import montre), facultatif
  extra       jsonb,          -- tout champ non prévu par ce schéma, pour ne jamais rien perdre
  created     timestamptz not null default now(),
  updated     timestamptz not null default now(),
  deleted     boolean not null default false,   -- suppression douce
  primary key (user_id, id),
  unique (user_id, ext_id)
);
create index seances_user_date on public.seances (user_id, date);

-- ---------------------------------------------------------------- records
create table public.pb (
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  id       text not null,
  nage     text not null check (nage in ('Crawl','Brasse','Dos','Papillon','4 nages','Course')),
  dist     integer not null check (dist > 0),
  bassin   smallint check (bassin in (25, 50)),
  temps    numeric not null check (temps > 0),
  date     date not null,
  note     text,
  extra    jsonb,
  updated  timestamptz not null default now(),
  deleted  boolean not null default false,
  primary key (user_id, id),
  check ((nage = 'Course') = (bassin is null))
);

-- ---------------------------------------------------------------- updated automatique
create function public.toucher_updated() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated := now();
  return new;
end $$;

create trigger seances_updated before update on public.seances
  for each row execute function public.toucher_updated();
create trigger pb_updated before update on public.pb
  for each row execute function public.toucher_updated();

-- ---------------------------------------------------------------- RLS : chaque ligne à son propriétaire
alter table public.seances enable row level security;
alter table public.pb      enable row level security;

create policy seances_proprietaire on public.seances for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy pb_proprietaire on public.pb for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Aucune politique pour anon : sans connexion, rien n'est lisible ni modifiable.
-- Pas de DELETE depuis l'app (suppression douce), mais la politique « for all » le permet
-- au propriétaire, pour un nettoyage volontaire.

-- ---------------------------------------------------------------- temps réel (iPhone <-> Mac)
alter publication supabase_realtime add table public.seances, public.pb;
