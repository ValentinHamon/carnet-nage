-- Carnet de nage : import montre, garder le temps écoulé à part (03/12/2026, demande de Valentin)
-- À exécuter tel quel dans Supabase > SQL Editor, après 20261203_02_import_montre_jour.sql.
-- Ne modifie aucune ligne existante : remplace seulement la fonction importer_montre.
--
-- La montre donne le temps écoulé (pauses comprises). Il est gardé dans extra.duree_ecoulee (s), jamais
-- modifié dans l'app. `duree` part de cette valeur ; Valentin la corrige s'il a fait des pauses, et c'est
-- elle qui compte dans les totaux.
-- Un appel rejoué le même jour (synchro incomplète) :
--   - fait grandir dist et extra.duree_ecoulee, tant que la séance n'est pas supprimée et que l'effort
--     n'est pas noté ;
--   - ne change `duree` que si Valentin ne l'a pas corrigée (duree = ancien temps écoulé).
-- Deux nages le même jour : voir 20261203_02 et docs/raccourci-montre.md (limite assumée).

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
    raise exception 'plus de 4 h entre la première et la dernière longueur : plusieurs nages ? Note-les à la main'
      using errcode = '22023';
  end if;

  jour := (debut at time zone 'America/Toronto')::date;
  sid  := 'montre-' || to_char(jour, 'YYYY-MM-DD');

  insert into public.seances (user_id, id, date, sport, dist, duree, source, ext_id, created, extra)
  values (uid, sid, jour, 'Natation', round(dist), duree, 'montre', 'nage:' || to_char(jour, 'YYYY-MM-DD'), debut,
          jsonb_build_object('duree_ecoulee', duree))
  on conflict (user_id, id) do update
    set dist  = greatest(public.seances.dist, excluded.dist),
        -- duree suit le temps écoulé seulement si Valentin ne l'a pas corrigée
        duree = case
                  when public.seances.duree = coalesce((public.seances.extra->>'duree_ecoulee')::integer, public.seances.duree)
                  then greatest(public.seances.duree, excluded.duree)
                  else public.seances.duree
                end,
        extra = coalesce(public.seances.extra, '{}'::jsonb) || jsonb_build_object('duree_ecoulee',
                  greatest(coalesce((public.seances.extra->>'duree_ecoulee')::integer, public.seances.duree), excluded.duree))
    where public.seances.source = 'montre' and public.seances.effort is null
      and not public.seances.deleted
      and (excluded.dist > public.seances.dist
           or excluded.duree > coalesce((public.seances.extra->>'duree_ecoulee')::integer, public.seances.duree))
  returning (xmax = 0) into neuve;

  return jsonb_build_object('ok', true,
    'statut', case when neuve then 'ajoutee' when neuve is not null then 'completee' else 'deja' end,
    'id', sid, 'dist', round(dist), 'duree', duree);
end $$;

revoke all on function public.importer_montre(text, timestamptz, timestamptz, numeric) from public;
grant execute on function public.importer_montre(text, timestamptz, timestamptz, numeric) to anon, authenticated;
