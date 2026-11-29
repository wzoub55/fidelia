-- The counter and each card change commit together. Concurrent enrollments
-- compete for the same shop row even when the application has several replicas.
lock table fidelia.cards in share row exclusive mode;
create table fidelia_private.launch_card_counts (
  shop_id uuid primary key references fidelia.shops(id) on delete cascade,
  active_cards bigint not null check (active_cards >= 0)
);
insert into fidelia_private.launch_card_counts(shop_id, active_cards)
select shop_id, count(*) from fidelia.cards where archived_at is null group by shop_id;

create function fidelia_private.enforce_launch_capacity() returns trigger
language plpgsql security definer set search_path='' as $$
declare previous_shop uuid; next_shop uuid;
begin
  if tg_op <> 'INSERT' then
    if old.archived_at is null then previous_shop := old.shop_id; end if;
  end if;
  if tg_op <> 'DELETE' then
    if new.archived_at is null then next_shop := new.shop_id; end if;
  end if;
  if previous_shop is not distinct from next_shop then return null; end if;
  if previous_shop is not null then
    update fidelia_private.launch_card_counts set active_cards=active_cards-1 where shop_id=previous_shop;
  end if;
  if next_shop is not null then
    insert into fidelia_private.launch_card_counts as counts(shop_id,active_cards)
    values(next_shop,1) on conflict(shop_id) do update set active_cards=counts.active_cards+1
    where counts.active_cards < 50;
    if not found then raise exception 'Limite de 50 cartes actives atteinte pour ce commerce.'; end if;
  end if;
  return null;
end $$;
revoke all on function fidelia_private.enforce_launch_capacity() from public;
create trigger enforce_launch_capacity after insert or delete or update of shop_id, archived_at on fidelia.cards
for each row execute function fidelia_private.enforce_launch_capacity();

-- This release offers only the free pilot. A future migration can open billing.
insert into fidelia.settings(key,value) values('launch_free','true'::jsonb)
on conflict(key) do update set value=excluded.value;
alter table fidelia.settings add constraint launch_offer_is_free check(key <> 'launch_free' or value='true'::jsonb);
