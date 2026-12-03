-- Carnet de nage : import montre, une séance par jour de nage (03/12/2026, après la revue CodeRabbit)
-- À exécuter tel quel dans Supabase > SQL Editor, après 20261203_import_montre.sql.
-- Ne modifie aucune ligne existante : remplace seulement la fonction importer_montre.
--
-- Avant : l'identité de la séance venait du début du premier échantillon. Si un échantillon plus
-- ancien arrivait après une première synchro, un nouvel appel créait une deuxième séance.
-- Maintenant : une nage par jour (heure de Montréal). id = montre-AAAA-MM-JJ, ext_id = nage:AAAA-MM-JJ.
-- Un appel rejoué complète la séance du jour tant que l'effort n'est pas noté et qu'elle n'est pas
-- supprimée : distance et durée ne font que grandir (on garde la plus grande de chaque) ; sinon rien.
-- Deux nages le même jour : le Raccourci envoie le total du jour et le serveur ne peut pas les
-- distinguer. Si l'effort de la première est noté, rien ne change ; sinon elles sont fusionnées (pause
-- comprise), ou refusées si plus de 4 h les séparent. Limite assumée (rare) : voir docs/raccourci-montre.md.

create or replace function public.importer_montre(jeton text, debut timestamptz, fin timestamptz, dist numeric)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid   uuid;
  jour  date;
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
     or duree < 60
     or debut > now() + interval '1 hour' then
    raise exception 'nage invalide : % m en % s', dist, duree using errcode = '22023';
  end if;
  if duree > 4 * 3600 then
    raise exception 'plusieurs nages aujourd''hui : la première est déjà dans le carnet, note la suivante à la main'
      using errcode = '22023';
  end if;

  jour := (debut at time zone 'America/Toronto')::date;
  sid  := 'montre-' || to_char(jour, 'YYYY-MM-DD');

  insert into public.seances (user_id, id, date, sport, dist, duree, source, ext_id, created)
  values (uid, sid, jour, 'Natation', round(dist), duree, 'montre', 'nage:' || to_char(jour, 'YYYY-MM-DD'), debut)
  on conflict (user_id, id) do update
    set dist  = greatest(public.seances.dist, excluded.dist),
        duree = greatest(public.seances.duree, excluded.duree)
    where public.seances.source = 'montre' and public.seances.effort is null
      and not public.seances.deleted
      and (excluded.dist > public.seances.dist or excluded.duree > public.seances.duree)
  returning (xmax = 0) into neuve;

  return jsonb_build_object('ok', true,
    'statut', case when neuve then 'ajoutee' when neuve is not null then 'completee' else 'deja' end,
    'id', sid, 'dist', round(dist), 'duree', duree);
end $$;

revoke all on function public.importer_montre(text, timestamptz, timestamptz, numeric) from public;
grant execute on function public.importer_montre(text, timestamptz, timestamptz, numeric) to anon, authenticated;
