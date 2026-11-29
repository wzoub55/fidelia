-- Converti depuis la version Supabase : schéma fidelia, sans rôles PostgREST.
alter table fidelia.shops add column billing_required boolean not null default true;

alter table fidelia.shops add column grace_days smallint not null default 30 check(grace_days between 0 and 365);

alter table fidelia.shops add column email_quota integer not null default 100 check(email_quota between 0 and 100000);

create table fidelia.billing (
  shop_id uuid primary key references fidelia.shops(id), customer text unique, subscription text unique,
  status text not null default 'none', paid_until timestamptz, cancel_at_period_end boolean not null default false,
  event_created bigint not null default 0, sms_credits integer not null default 0 check(sms_credits>=0)
);

create table fidelia.stripe_events (id text primary key, shop_id uuid not null references fidelia.shops(id), created_at timestamptz not null default now());

create table fidelia.sms_packs (checkout_id text primary key, shop_id uuid not null references fidelia.shops(id), credits integer not null check(credits>0), created_at timestamptz not null default now());

create table fidelia.campaigns (
  id uuid primary key, shop_id uuid not null references fidelia.shops(id), actor uuid not null references fidelia.users(id),
  channel text not null check(channel in ('email','sms')), segment text not null check(segment in ('near','reward','absent')),
  days smallint not null check(days between 1 and 365), subject text not null, message text not null,
  created_at timestamptz not null default now(), unique(shop_id,id)
);

create index campaigns_shop_recent on fidelia.campaigns(shop_id,created_at desc);

create table fidelia.deliveries (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null, campaign_id uuid not null, card_id uuid not null,
  body text not null, channel text not null check(channel in ('email','sms')), credits integer not null default 0 check(credits>=0),
  state text not null default 'queued' check(state in ('queued','sending','accepted','delivered','failed','excluded','uncertain')),
  attempts integer not null default 0, next_at timestamptz not null default now(), lease_until timestamptz,
  provider_id text unique, delivered_at timestamptz, refunded boolean not null default false, created_at timestamptz not null default now(),
  unique(campaign_id,card_id),
  foreign key(shop_id,campaign_id) references fidelia.campaigns(shop_id,id) on delete cascade,
  foreign key(shop_id,card_id) references fidelia.cards(shop_id,id) on delete cascade
);

create index deliveries_due on fidelia.deliveries(state,next_at);

create index deliveries_shop_month on fidelia.deliveries(shop_id,created_at);

create table fidelia.delivery_signals (
  provider_id text primary key, state text not null, exclusion text, received_at timestamptz not null default now()
);

create table fidelia.marketing_exclusions (
  shop_id uuid not null, card_id uuid not null, channel text not null, reason text not null,
  at timestamptz not null default now(), primary key(shop_id,card_id,channel),
  foreign key(shop_id,card_id) references fidelia.cards(shop_id,id) on delete cascade
);

create function fidelia_private.billing_allows(p_shop uuid,p_action text) returns boolean language sql stable set search_path='' as $$
 select coalesce((select case
  when s.suspended then false
  when (not s.billing_required and b.subscription is null) or s.is_demo then true
  when b.status not in ('unpaid','incomplete','incomplete_expired','paused') and b.paid_until>now() then true
  when p_action='reward' and b.paid_until+make_interval(days=>s.grace_days)>now() then true
  else false end from fidelia.shops s left join fidelia.billing b on b.shop_id=s.id where s.id=p_shop),false)
$$;

create function fidelia.fidelia_billing_guard() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_table_name='cards' then
    if not fidelia_private.billing_allows(new.shop_id,'member') then raise exception 'Abonnement requis pour les nouvelles inscriptions'; end if;
  elsif new.kind<>'reversal' and not fidelia_private.billing_allows(new.shop_id,new.kind) then
    raise exception 'Abonnement requis pour cette opération';
  end if;
  return new;
end $$;

create trigger card_billing before insert on fidelia.cards for each row execute function fidelia.fidelia_billing_guard();

create trigger movement_billing before insert on fidelia.movements for each row execute function fidelia.fidelia_billing_guard();

create function fidelia.fidelia_stripe(p_event text,p_shop uuid,p_created bigint,p_customer text,p_subscription text,p_status text,p_until timestamptz,p_cancel boolean,p_checkout text,p_credits integer) returns boolean
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_shop::text,1));
  insert into fidelia.stripe_events(id,shop_id) values(p_event,p_shop) on conflict do nothing;
  if not found then return false; end if;
  insert into fidelia.billing(shop_id,customer) values(p_shop,p_customer) on conflict(shop_id) do nothing;
  if p_checkout is not null and p_credits>0 then
    insert into fidelia.sms_packs(checkout_id,shop_id,credits) values(p_checkout,p_shop,p_credits) on conflict do nothing;
    if found then update fidelia.billing set sms_credits=sms_credits+p_credits where shop_id=p_shop; end if;
  end if;
  if p_subscription is not null then
    update fidelia.billing set customer=p_customer,subscription=p_subscription,status=p_status,paid_until=coalesce(p_until,case when subscription=p_subscription then paid_until end),
      cancel_at_period_end=p_cancel,event_created=p_created
    where shop_id=p_shop and event_created<=p_created
      and (subscription is null or subscription=p_subscription or p_status in ('active','trialing'));
  end if;
  return true;
end $$;

create function fidelia.fidelia_targets(p_shop uuid,p_channel text,p_segment text,p_days smallint)
returns table(id uuid,phone text) language sql stable set search_path='' as $$
  select c.id,c.phone from fidelia.cards c
  join fidelia.shops s on s.id=c.shop_id
  join fidelia.programs p on (p.shop_id,p.id)=(c.shop_id,c.program_id)
  join fidelia.consent a on (a.shop_id,a.card_id)=(c.shop_id,c.id)
  where c.shop_id=p_shop and c.archived_at is null and not s.suspended and not s.is_demo and not c.is_demo and a.channel=p_channel and a.allowed
    and not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(c.shop_id,c.id,p_channel))
    and case p_segment
      when 'near' then c.count=p.threshold-1
      when 'reward' then c.count=p.threshold
      when 'absent' then (select max((m.occurred_at at time zone s.timezone)::date) from fidelia.movements m
        where m.shop_id=c.shop_id and m.card_id=c.id and m.kind='purchase' and not exists(select 1 from fidelia.movements u where u.reverse_id=m.id)
      ) <= (now() at time zone s.timezone)::date-p_days
      else false end
  order by c.id limit 1001
$$;

create function fidelia.fidelia_queue(p_id uuid,p_actor uuid,p_shop uuid,p_channel text,p_segment text,p_days smallint,p_subject text,p_message text,p_recipients jsonb) returns integer
language plpgsql set search_path='' as $$
declare needed int; quota int; zone text; n int; month_start timestamptz; balance int;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_shop::text,2));
  if not exists(select 1 from fidelia.staff where shop_id=p_shop and user_id=p_actor and (role='manager' or marketing) for share)
    then raise exception 'Accès refusé'; end if;
  if exists(select 1 from fidelia.campaigns where id=p_id and shop_id=p_shop and actor=p_actor) then
    return (select count(*) from fidelia.deliveries where campaign_id=p_id);
  end if;
  if not fidelia_private.billing_allows(p_shop,'campaign') then raise exception 'Abonnement requis pour les campagnes'; end if;
  select count(*) into n from jsonb_to_recordset(p_recipients) as q(card uuid)
    join fidelia.fidelia_targets(p_shop,p_channel,p_segment,p_days) target on target.id=q.card;
  if n<>jsonb_array_length(p_recipients) then raise exception 'Campagne actualisée. Recalculez les destinataires.'; end if;
  if n<1 or n>1000 then raise exception 'Campagne sans destinataire ou trop volumineuse'; end if;
  if p_channel='email' then
    select email_quota,timezone into quota,zone from fidelia.shops where id=p_shop;
    month_start := date_trunc('month', now() at time zone zone) at time zone zone;
    if n+(select count(*) from fidelia.deliveries where shop_id=p_shop and channel='email' and created_at>=month_start and state not in ('excluded','failed'))>quota
      then raise exception 'Quota e-mail mensuel insuffisant'; end if;
  else
    select sum(q.credits) into needed from jsonb_to_recordset(p_recipients) as q(credits integer);
    update fidelia.billing set sms_credits=sms_credits-needed where shop_id=p_shop and sms_credits>=needed returning sms_credits into balance;
    if not found then raise exception 'Crédits SMS insuffisants'; end if;
  end if;
  insert into fidelia.campaigns(id,shop_id,actor,channel,segment,days,subject,message)
    values(p_id,p_shop,p_actor,p_channel,p_segment,p_days,p_subject,p_message);
  insert into fidelia.deliveries(id,shop_id,campaign_id,card_id,channel,body,credits)
    select q.id,p_shop,p_id,q.card,p_channel,q.body,q.credits from jsonb_to_recordset(p_recipients) as q(id uuid,card uuid,body text,credits integer);
  return n;
end $$;

create function fidelia.fidelia_claim_deliveries() returns setof fidelia.deliveries
language plpgsql set search_path='' as $$
begin
  update fidelia.deliveries set state='uncertain',lease_until=null
    where state='sending' and lease_until<now() and (channel='sms' or created_at<now()-interval '20 hours');
  return query with picked as (
    select id from fidelia.deliveries where next_at<=now() and (
      state='queued' or (channel='email' and state='sending' and lease_until<now()))
    order by next_at limit 8 for update skip locked
  ) update fidelia.deliveries d set state='sending',attempts=attempts+1,lease_until=now()+interval '3 minutes'
  from picked where d.id=picked.id returning d.*;
end $$;

create function fidelia.fidelia_delivery_allowed(p_id uuid) returns boolean language sql stable set search_path='' as $$
  select coalesce((select fidelia_private.billing_allows(d.shop_id,'campaign') and c.allowed and not s.is_demo
    and not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(d.shop_id,d.card_id,d.channel))
    and exists(select 1 from fidelia.staff a where a.shop_id=d.shop_id and a.user_id=k.actor and (a.role='manager' or a.marketing))
    from fidelia.deliveries d join fidelia.campaigns k on k.id=d.campaign_id
    join fidelia.shops s on s.id=d.shop_id join fidelia.consent c on (c.shop_id,c.card_id,c.channel)=(d.shop_id,d.card_id,d.channel)
    where d.id=p_id and d.state='sending'),false)
$$;

create function fidelia.fidelia_delivery_status(p_id uuid,p_provider text,p_state text,p_retry boolean default false,p_refund boolean default false,p_exclusion text default null) returns void
language plpgsql set search_path='' as $$
declare row fidelia.deliveries; signal fidelia.delivery_signals;
begin
  if p_provider is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_provider,3));
    if p_id is null then
      insert into fidelia.delivery_signals(provider_id,state,exclusion) values(p_provider,p_state,p_exclusion)
      on conflict(provider_id) do update set state=case when excluded.exclusion is not null then excluded.state else fidelia.delivery_signals.state end,
        exclusion=coalesce(excluded.exclusion,fidelia.delivery_signals.exclusion);
    elsif p_state='accepted' then
      select * into signal from fidelia.delivery_signals where provider_id=p_provider;
      if found then p_state:=signal.state; p_exclusion:=signal.exclusion; end if;
    end if;
  end if;
  select * into row from fidelia.deliveries where (p_id is not null and id=p_id) or (p_id is null and p_provider is not null and provider_id=p_provider) for update;
  if not found then return; end if;
  if row.provider_id is not null and p_provider is not null and row.provider_id<>p_provider then return; end if;
  if p_exclusion is not null then
    insert into fidelia.marketing_exclusions(shop_id,card_id,channel,reason) values(row.shop_id,row.card_id,row.channel,p_exclusion)
      on conflict(shop_id,card_id,channel) do nothing;
  end if;
  if row.state in ('delivered','excluded','failed') then return; end if;
  if p_retry and row.channel='email' and row.attempts<5 and row.created_at>now()-interval '20 hours' then
    update fidelia.deliveries set state='queued',lease_until=null,next_at=now()+make_interval(secs=>30*row.attempts) where id=row.id;
    return;
  end if;
  if p_retry then p_state:='uncertain'; end if;
  if p_refund and row.channel='sms' and not row.refunded then
    update fidelia.billing set sms_credits=sms_credits+row.credits where shop_id=row.shop_id;
  end if;
  update fidelia.deliveries set state=p_state,lease_until=null,
    delivered_at=case when p_state='delivered' then coalesce(delivered_at,now()) else delivered_at end,
    provider_id=coalesce(p_provider,provider_id),refunded=refunded or p_refund where id=row.id;
end $$;
