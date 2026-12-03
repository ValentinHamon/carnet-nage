-- Carnet de nage : import des nages de l'Apple Watch par un Raccourci iOS (03/12/2026)
-- À exécuter tel quel dans Supabase > SQL Editor. Ne modifie aucune ligne existante de seances, pb ou types.
--
-- Le Raccourci se lance à la fin d'un entraînement « sports aquatiques », additionne les échantillons
-- « Distance de nage » des 3 dernières heures et appelle importer_montre(). Pas de connexion : il présente
-- un jeton secret, dont seule l'empreinte SHA-256 est gardée ici. Le jeton ne permet que d'ajouter
-- une séance de nage ; il ne lit, ne modifie et ne supprime rien.
-- Unités : dist en mètres, duree en secondes (comme partout).

-- ---------------------------------------------------------------- jetons (un par compte)
create table public.jetons_import (
  user_id    uuid primary key references auth.users on delete cascade,
  empreinte  text not null unique,             -- sha256 du jeton, en hexadécimal
  created    timestamptz not null default now()
);
-- RLS sans aucune politique : illisible depuis l'app, même connecté.
alter table public.jetons_import enable row level security;
revoke all on public.jetons_import from anon, authenticated;
grant select, insert, update, delete on public.jetons_import to service_role;  -- scripts/jeton_montre.py

-- ---------------------------------------------------------------- ajout d'une nage
-- debut / fin : début du premier et fin du dernier échantillon « Distance de nage ».
-- La date est celle de Montréal. ext_id = début de la nage, ce qui rend l'appel rejouable sans doublon.
-- Rejoué plus tard (la montre n'avait pas fini de synchroniser), il complète la distance et la durée,
-- seulement si la séance n'a pas encore été touchée : effort pas noté, pas supprimée.
-- Réponse : statut = ajoutee, completee ou deja.
create function public.importer_montre(jeton text, debut timestamptz, fin timestamptz, dist numeric)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid   uuid;
  ext   text;
  sid   text;
  duree integer;
  neuve boolean;
begin
  select j.user_id into uid from public.jetons_import j
   where j.empreinte = encode(sha256(convert_to(coalesce(jeton, ''), 'UTF8')), 'hex');
  if uid is null then
    raise exception 'jeton inconnu' using errcode = '28000';
  end if;

  duree := round(extract(epoch from (fin - debut)));
  if debut is null or fin is null or dist is null
     or dist < 25 or dist > 10000
     or duree < 60 or duree > 4 * 3600
     or debut > now() + interval '1 hour' then
    raise exception 'nage invalide : % m en % s', dist, duree using errcode = '22023';
  end if;

  ext := 'nage:' || to_char(debut at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  sid := 'montre-' || extract(epoch from date_trunc('second', debut))::bigint;

  insert into public.seances (user_id, id, date, sport, dist, duree, source, ext_id, created)
  values (uid, sid, (debut at time zone 'America/Toronto')::date, 'Natation', round(dist), duree,
          'montre', ext, debut)
  on conflict (user_id, id) do update set dist = excluded.dist, duree = excluded.duree
    where public.seances.source = 'montre' and public.seances.effort is null
      and not public.seances.deleted and excluded.dist > public.seances.dist
  returning (xmax = 0) into neuve;

  return jsonb_build_object('ok', true,
    'statut', case when neuve then 'ajoutee' when neuve is not null then 'completee' else 'deja' end,
    'id', sid, 'dist', round(dist), 'duree', duree);
end $$;

revoke all on function public.importer_montre(text, timestamptz, timestamptz, numeric) from public;
grant execute on function public.importer_montre(text, timestamptz, timestamptz, numeric) to anon, authenticated;
