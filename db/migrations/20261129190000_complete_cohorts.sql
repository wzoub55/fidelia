-- Le jour J+45 doit être terminé dans le fuseau du commerce.
-- Origine du lien public, enregistrée uniquement à la création de la carte.
alter table fidelia.cards add column source_shop uuid references fidelia.shops(id) on delete set null;
create index cards_partner_origin on fidelia.cards(shop_id,source_shop) where source_shop is not null;

create or replace function fidelia.fidelia_metrics(p_shop uuid) returns jsonb language sql stable set search_path = '' as $$
  with shop as (select timezone zone, is_demo, (now() at time zone timezone)::date today from fidelia.shops where id=p_shop),
  effective as (
    select m.card_id,m.kind,(m.occurred_at at time zone shop.zone)::date as day from fidelia.movements m
    join fidelia.cards c on (c.shop_id,c.id)=(m.shop_id,m.card_id) cross join shop
    where m.shop_id=p_shop and not shop.is_demo and not exists(select 1 from fidelia.movements undo where undo.reverse_id=m.id)
      and m.kind in ('purchase','reward')
  ), visits as (select card_id,min(day) first_day,max(day) last_day from effective where kind='purchase' group by card_id)
  select jsonb_build_object(
    'purchases',(select count(*) from effective where kind='purchase' and day=shop.today),
    'rewards',(select count(*) from effective where kind='reward' and day=shop.today),
    'enrollments',(select count(*) from fidelia.cards where shop_id=p_shop and not shop.is_demo and (created_at at time zone shop.zone)::date=shop.today),
    'available',(select count(*) from fidelia.cards c join fidelia.programs p on (p.shop_id,p.id)=(c.shop_id,c.program_id) where c.shop_id=p_shop and not shop.is_demo and c.count=p.threshold),
    'absent',(select count(*) from visits where last_day<=shop.today-45),
    'partnerFirstPurchases',(select count(*) from visits v join fidelia.cards c on c.id=v.card_id and c.shop_id=p_shop where c.source_shop is not null),
    'eligible',(select count(*) from visits where first_day<shop.today-45),
    'returning',(select count(*) from visits v where v.first_day<shop.today-45 and exists(select 1 from effective e where e.card_id=v.card_id and e.kind='purchase' and e.day between v.first_day+1 and v.first_day+45)),
    'week',(select jsonb_agg(jsonb_build_object('day', (array['L','Ma','Me','J','V','S','D'])[extract(isodow from d)::integer],
      'total',(select count(*) from effective where kind='purchase' and day=d::date)) order by d)
      from generate_series((shop.today-6)::timestamp,shop.today::timestamp,interval '1 day') as dates(d))
  ) from shop
$$;
