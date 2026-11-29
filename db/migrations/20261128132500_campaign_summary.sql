-- Converti depuis la version Supabase : schéma fidelia, sans rôles PostgREST.
create function fidelia.fidelia_campaign_summary(p_shop uuid,p_campaigns uuid[])
returns table(campaign_id uuid,state text,total bigint) language sql stable set search_path='' as $$
  select d.campaign_id,d.state,count(*) from fidelia.deliveries d
  where d.shop_id=p_shop and d.campaign_id=any(p_campaigns) group by d.campaign_id,d.state
$$;

create function fidelia.fidelia_campaign_returns(p_shop uuid,p_campaigns uuid[])
returns table(campaign_id uuid,eligible bigint,returned bigint) language sql stable set search_path='' as $$
  select d.campaign_id,count(*),count(*) filter (where exists(
    select 1 from fidelia.movements m where m.shop_id=d.shop_id and m.card_id=d.card_id and m.kind='purchase'
      and m.occurred_at>d.delivered_at and m.occurred_at<=d.delivered_at+interval '30 days'
      and not exists(select 1 from fidelia.movements u where u.reverse_id=m.id)
  )) from fidelia.deliveries d join fidelia.cards c on (c.shop_id,c.id)=(d.shop_id,d.card_id)
  where d.shop_id=p_shop and d.campaign_id=any(p_campaigns) and d.delivered_at<=now()-interval '30 days'
    and not c.is_demo and c.archived_at is null group by d.campaign_id
$$;
