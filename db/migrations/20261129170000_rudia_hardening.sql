create function fidelia.rudia_remove_staff(p_shop uuid,p_actor uuid,p_target uuid) returns text
language plpgsql set search_path='' as $$
declare
  actor_role text;
  target_role text;
begin
  -- Sérialise les départs et révocations, ainsi que la fermeture de l'établissement.
  perform 1 from fidelia.shops where id=p_shop and not suspended for update;
  if not found then return 'Accès refusé.'; end if;

  select role into actor_role from fidelia.staff where shop_id=p_shop and user_id=p_actor;
  if actor_role is null or (p_actor<>p_target and actor_role<>'manager') then
    return 'Accès refusé.';
  end if;

  select role into target_role from fidelia.staff where shop_id=p_shop and user_id=p_target;
  if target_role='manager' and not exists (
    select 1 from fidelia.staff where shop_id=p_shop and role='manager' and user_id<>p_target
  ) then
    return 'Accès refusé : nommez un autre gérant avant de quitter cet établissement.';
  end if;

  delete from fidelia.staff where shop_id=p_shop and user_id=p_target;
  return null;
end $$;

-- Une ancienne relance en file peut correspondre à un e-mail déjà accepté.
update fidelia.deliveries set state='uncertain',lease_until=null
where channel='email' and state='queued' and attempts>0;

create or replace function fidelia.fidelia_claim_deliveries() returns setof fidelia.deliveries
language plpgsql set search_path='' as $$
begin
  update fidelia.deliveries set state='uncertain',lease_until=null
    where (state='sending' and lease_until<now())
       or (channel='email' and state='queued' and attempts>0);

  return query with picked as (
    select id from fidelia.deliveries where state='queued' and next_at<=now()
    order by next_at limit 8 for update skip locked
  ) update fidelia.deliveries d set state='sending',attempts=attempts+1,lease_until=now()+interval '3 minutes'
  from picked where d.id=picked.id returning d.*;
end $$;
