-- Converti depuis la version Supabase : schéma fidelia, sans rôles PostgREST.
alter table fidelia.shops
  add column welcome_stamps smallint not null default 0 check(welcome_stamps between 0 and 10),
  add column referral_stamps smallint not null default 1 check(referral_stamps between 0 and 10),
  add column birthday_stamps smallint not null default 1 check(birthday_stamps between 0 and 10),
  add column happy_hours jsonb not null default '[]' check(jsonb_typeof(happy_hours)='array' and jsonb_array_length(happy_hours)<=7),
  add column review_url text check(review_url is null or review_url ~ '^https://'),
  add column latitude double precision check(latitude between -90 and 90),
  add column longitude double precision check(longitude between -180 and 180),
  add column partner_offer text check(char_length(partner_offer)<=120),
  add column category text check(char_length(category)<=40),
  add column free_members integer not null default 50 check(free_members between 0 and 100000),
  add column api_key_hash text unique,
  add column last_broadcast_at timestamptz,
  add constraint shops_location check((latitude is null)=(longitude is null));

alter table fidelia.shops alter column welcome_stamps set default 1;

alter table fidelia.billing add column plan text not null default 'essentiel' check(plan in ('essentiel','pro'));

alter table fidelia.cards
  add column birth_month smallint check(birth_month between 1 and 12),
  add column birth_day smallint check(birth_day between 1 and 31),
  add column referral_code text,
  add column referred_by uuid,
  add column referral_rewarded boolean not null default false,
  add column wallet_message text check(char_length(wallet_message)<=300),
  add column wallet_message_at timestamptz,
  add constraint cards_birthday check((birth_month is null)=(birth_day is null)),
  add constraint cards_referrer foreign key(shop_id,referred_by) references fidelia.cards(shop_id,id) on delete set null (referred_by);

update fidelia.cards set referral_code=lower(substr(replace(gen_random_uuid()::text,'-',''),1,8)) where referral_code is null;

alter table fidelia.cards alter column referral_code set default lower(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  alter column referral_code set not null, add constraint cards_referral_code unique(shop_id,referral_code);

alter table fidelia.movements alter column actor drop not null;

alter table fidelia.movements add column spend_cents integer check(spend_cents between 0 and 10000000);

alter table fidelia.movements drop constraint movements_kind_check;

alter table fidelia.movements add constraint movements_kind_check check(kind in ('purchase','reward','paper','reversal','bonus'));

alter table fidelia.campaigns alter column actor drop not null;

alter table fidelia.campaigns drop constraint campaigns_channel_check;

alter table fidelia.campaigns add constraint campaigns_channel_check check(channel in ('email','sms','wallet'));

alter table fidelia.campaigns drop constraint campaigns_segment_check;

alter table fidelia.campaigns add constraint campaigns_segment_check check(segment in ('near','reward','absent','all','auto-birthday','auto-winback','auto-near'));

create table fidelia.automations (
  shop_id uuid not null references fidelia.shops(id), kind text not null check(kind in ('birthday','winback','near')),
  enabled boolean not null default false, channel text not null default 'wallet' check(channel in ('wallet','email')),
  days smallint not null default 30 check(days between 7 and 365),
  message text not null check(char_length(message) between 3 and 300),
  updated_at timestamptz not null default now(), primary key(shop_id,kind)
);

create table fidelia.automation_runs (
  shop_id uuid not null, kind text not null, card_id uuid not null, period text not null, at timestamptz not null default now(),
  primary key(shop_id,kind,card_id,period),
  foreign key(shop_id,card_id) references fidelia.cards(shop_id,id) on delete cascade
);

create table fidelia.partnerships (
  id uuid primary key default gen_random_uuid(), requester uuid not null references fidelia.shops(id), target uuid not null references fidelia.shops(id),
  accepted_at timestamptz, created_at timestamptz not null default now(), check(requester<>target)
);

create unique index partnerships_pair on fidelia.partnerships(least(requester,target),greatest(requester,target));

create index partnerships_target on fidelia.partnerships(target);

create or replace function fidelia_private.billing_allows(p_shop uuid,p_action text) returns boolean language sql stable set search_path='' as $$
 select coalesce((select case
  when s.suspended then false
  when (not s.billing_required and b.subscription is null) or s.is_demo then true
  when b.status not in ('unpaid','incomplete','incomplete_expired','paused') and b.paid_until>now() then true
  when p_action='reward' and b.paid_until+make_interval(days=>s.grace_days)>now() then true
  when p_action<>'campaign' and (select count(*) from fidelia.cards c where c.shop_id=s.id and c.archived_at is null)
    < s.free_members + case when p_action='member' then 0 else 1 end then true
  else false end from fidelia.shops s left join fidelia.billing b on b.shop_id=s.id where s.id=p_shop),false)
$$;

drop function fidelia.fidelia_operate(uuid,uuid,uuid,integer,text,smallint,text);

drop function fidelia_private.operate(uuid,uuid,uuid,uuid,integer,text,smallint,text);

create function fidelia_private.apply(actor uuid,label text,p_shop uuid,p_card uuid,p_key uuid,p_version integer,p_kind text,p_amount smallint,p_reason text,p_spend integer) returns integer
language plpgsql security definer set search_path='' as $$
declare
  cfg fidelia.shops; c fidelia.cards; prior fidelia.movements; undone fidelia.movements; ref fidelia.cards;
  lim smallint; n smallint; pgm uuid; cycle uuid; reward uuid; paper boolean; v integer; mult smallint:=1; rule jsonb; local timestamp; rewarded boolean;
begin
  if (p_kind in ('purchase','reward') and (p_reason is not null or p_amount is not null)) or (p_kind='reversal' and p_amount is not null)
    or (p_kind='bonus' and (p_amount is null or p_amount<1 or p_reason is null)) or (p_spend is not null and p_kind<>'purchase')
    then raise exception 'Action inconnue'; end if;
  select * into cfg from fidelia.shops where id=p_shop and not suspended for share;
  if not found then raise exception 'Accès refusé' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(1492026);
  select * into c from fidelia.cards where shop_id=p_shop and id=p_card and archived_at is null for update;
  if not found then raise exception 'Carte introuvable'; end if;

  select * into prior from fidelia.movements where shop_id=p_shop and operation_key=p_key;
  if found then
    if prior.card_id<>p_card or prior.kind<>p_kind or prior.expected_version<>p_version or prior.spend_cents is distinct from p_spend
      or (p_kind<>'purchase' and (prior.amount,prior.reason) is distinct from (p_amount,case when p_kind='paper' then 'Reprise papier' else p_reason end))
      then raise exception 'Cette confirmation appartient à une autre opération'; end if;
    return prior.version;
  end if;
  if c.version<>p_version then raise exception 'Carte actualisée par une autre caisse'; end if;

  select threshold into lim from fidelia.programs where shop_id=p_shop and id=c.program_id;
  n:=c.count; pgm:=c.program_id; cycle:=c.cycle_id; reward:=c.reward_id; paper:=c.paper_used; rewarded:=c.referral_rewarded;
  case p_kind
    when 'purchase' then
      if reward is not null then raise exception 'Un cadeau est déjà disponible'; end if;
      local := now() at time zone cfg.timezone;
      for rule in select value from jsonb_array_elements(cfg.happy_hours) loop
        if (rule->'days') @> to_jsonb(extract(isodow from local)::integer)
          and local::time >= (rule->>'start')::time and local::time < (rule->>'end')::time then
          mult := greatest(mult, least(3,(rule->>'multiplier')::smallint));
        end if;
      end loop;
      n:=least(n+mult,lim);
      if mult>1 then p_reason:='Bonus x'||mult; end if;
      if n=lim then reward:=gen_random_uuid(); end if;
      rewarded := c.referred_by is not null;
    when 'reward' then
      if reward is null then raise exception 'Aucun cadeau disponible'; end if;
      n:=0; pgm:=cfg.current_program; cycle:=gen_random_uuid(); reward:=null;
    when 'paper' then
      if p_amount is null or p_amount<0 or p_amount>lim or paper or reward is not null or
       exists(select 1 from fidelia.movements m where m.shop_id=p_shop and m.card_id=p_card and m.kind in ('purchase','reward')
         and not exists(select 1 from fidelia.movements r where r.reverse_id=m.id))
      then raise exception 'La reprise papier est réservée à l’ouverture de la carte'; end if;
      n:=least(n+p_amount,lim); paper:=true; p_reason:='Reprise papier';
      if n=lim then reward:=gen_random_uuid(); end if;
    when 'bonus' then
      if reward is not null then return c.version; end if;
      n:=least(n+p_amount,lim);
      if n=lim then reward:=gen_random_uuid(); end if;
    when 'reversal' then
      if length(trim(coalesce(p_reason,''))) not between 3 and 250 then raise exception 'Saisissez un motif de correction'; end if;
      select m.* into undone from fidelia.movements m where m.shop_id=p_shop and m.card_id=p_card and m.kind<>'reversal'
        and not exists(select 1 from fidelia.movements r where r.reverse_id=m.id) order by m.version desc limit 1;
      if not found then raise exception 'Aucun mouvement à corriger'; end if;
      n:=undone.before_count; pgm:=undone.before_program; cycle:=undone.before_cycle; reward:=undone.before_reward; paper:=undone.before_paper;
    else raise exception 'Action inconnue';
  end case;
  v:=c.version+1;
  update fidelia.cards set count=n, program_id=pgm, cycle_id=cycle, reward_id=reward, paper_used=paper, version=v, referral_rewarded=rewarded,
    updated_at=clock_timestamp(),wallet_tag=nextval('fidelia.wallet_change_seq') where id=c.id;
  insert into fidelia.movements(shop_id,card_id,operation_key,version,expected_version,kind,before_count,after_count,
    before_program,before_cycle,before_reward,before_paper,actor,actor_label,reason,amount,reverse_id,spend_cents)
    values(p_shop,p_card,p_key,v,p_version,p_kind,c.count,n,c.program_id,c.cycle_id,c.reward_id,c.paper_used,actor,label,p_reason,p_amount,undone.id,p_spend);
  insert into fidelia.wallet_jobs(card_id,shop_id,version) values(p_card,p_shop,v)
    on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0;
  -- Premier achat d’un filleul : le parrain reçoit son bonus une seule fois.
  if p_kind='purchase' and c.referred_by is not null and not c.referral_rewarded and cfg.referral_stamps>0 then
    select * into ref from fidelia.cards where shop_id=p_shop and id=c.referred_by and archived_at is null;
    if found then
      perform fidelia_private.apply(null,'Fidélia · parrainage',p_shop,ref.id,gen_random_uuid(),ref.version,'bonus',cfg.referral_stamps,'Parrainage de '||c.first_name,null);
    end if;
  end if;
  return v;
end $$;

create function fidelia_private.operate(actor uuid,p_shop uuid,p_card uuid,p_key uuid,p_version integer,p_kind text,p_amount smallint,p_reason text,p_spend integer) returns integer
language plpgsql security definer set search_path='' as $$
declare access fidelia.staff;
begin
  if p_kind not in ('purchase','reward','paper','reversal') then raise exception 'Action inconnue'; end if;
  if actor is null or actor is distinct from fidelia_private.uid() then raise exception 'Accès refusé' using errcode='42501'; end if;
  select * into access from fidelia.staff where shop_id=p_shop and user_id=actor for share;
  if not found or (p_kind='paper' and not(access.paper or access.role='manager'))
    or (p_kind='reversal' and access.role<>'manager') then raise exception 'Accès refusé' using errcode='42501'; end if;
  return fidelia_private.apply(actor,access.email,p_shop,p_card,p_key,p_version,p_kind,p_amount,p_reason,p_spend);
end $$;

create function fidelia.fidelia_operate(p_shop uuid,p_card uuid,p_key uuid,p_version integer,p_kind text,p_amount smallint default null,p_reason text default null,p_spend integer default null) returns integer
language plpgsql security invoker set search_path='' as $$
begin
  return fidelia_private.operate(fidelia_private.uid(),p_shop,p_card,p_key,p_version,p_kind,p_amount,p_reason,p_spend);
end $$;

create function fidelia.fidelia_pos(p_shop uuid,p_lookup text,p_key uuid,p_spend integer,p_kind text) returns jsonb
language plpgsql set search_path='' as $$
declare c fidelia.cards; v integer; previous integer;
begin
  if p_kind not in ('purchase','reward') then raise exception 'Action inconnue'; end if;
  select * into c from fidelia.cards where shop_id=p_shop and archived_at is null and (code=upper(p_lookup) or scan_token::text=lower(p_lookup));
  if not found then raise exception 'Carte introuvable'; end if;
  select expected_version into previous from fidelia.movements where shop_id=p_shop and operation_key=p_key;
  v := fidelia_private.apply(null,'Caisse connectée',p_shop,c.id,p_key,coalesce(previous,c.version),p_kind,null,null,case when p_kind='purchase' then p_spend end);
  select * into c from fidelia.cards where id=c.id;
  return jsonb_build_object('code',c.code,'firstName',c.first_name,'count',c.count,'version',v,'rewardAvailable',c.reward_id is not null);
end $$;

create or replace function fidelia.fidelia_consume_member(p_hash text) returns uuid
language plpgsql set search_path='' as $$
declare req fidelia.member_requests; shop fidelia.shops; cid uuid; ch text; allow boolean; wording text; sponsor uuid; m smallint; d smallint;
begin
  select * into req from fidelia.member_requests where hash=p_hash and consumed_at is null and expires_at>now() for update;
  if not found then return null; end if;
  select * into shop from fidelia.shops where id=req.shop_id and not suspended for share;
  if not found then return null; end if;
  update fidelia.member_requests set consumed_at=now(),enrollment=null where hash=p_hash;
  select id into cid from fidelia.cards where shop_id=req.shop_id and email=req.email;
  if cid is not null then return cid; end if;
  if req.enrollment is null then return null; end if;
  select id into sponsor from fidelia.cards where shop_id=shop.id and referral_code=lower(req.enrollment->>'ref') and archived_at is null and email<>req.email;
  m := nullif(req.enrollment->>'month','')::smallint; d := nullif(req.enrollment->>'day','')::smallint;
  if m is null or d is null then m:=null; d:=null; end if;
  insert into fidelia.cards(shop_id,first_name,last_name,email,phone,program_id,is_demo,birth_month,birth_day,referred_by)
  values(shop.id,req.enrollment->>'first',coalesce(req.enrollment->>'last',''),req.email,coalesce(req.enrollment->>'phone',''),shop.current_program,shop.is_demo,m,d,sponsor)
  on conflict(shop_id,email) do nothing returning id into cid;
  if cid is null then
    select id into cid from fidelia.cards where shop_id=req.shop_id and email=req.email;
    return cid;
  end if;
  foreach ch in array array['email','sms'] loop
    allow := coalesce((req.enrollment->>ch)::boolean,false);
    wording := 'J’accepte de recevoir les offres de '||shop.name||case when ch='email' then ' par e-mail.' else ' par SMS.' end;
    insert into fidelia.consent(shop_id,card_id,channel,allowed,wording) values(shop.id,cid,ch,allow,wording);
    insert into fidelia.consent_log(shop_id,card_id,channel,allowed,wording) values(shop.id,cid,ch,allow,wording);
  end loop;
  if shop.welcome_stamps>0 then
    perform fidelia_private.apply(null,'Fidélia · bienvenue',shop.id,cid,gen_random_uuid(),0,'bonus',shop.welcome_stamps,'Bonus de bienvenue',null);
  end if;
  return cid;
end $$;

create function fidelia.fidelia_growth(p_actor uuid,p_shop uuid,p_settings jsonb) returns void
language plpgsql set search_path='' as $$
declare rule jsonb; before fidelia.shops; after fidelia.shops;
begin
  if not exists(select 1 from fidelia.staff where shop_id=p_shop and user_id=p_actor and role='manager') then raise exception 'Accès refusé'; end if;
  for rule in select value from jsonb_array_elements(coalesce(p_settings->'happy_hours','[]')) loop
    if jsonb_typeof(rule->'days')<>'array' or jsonb_array_length(rule->'days') not between 1 and 7
      or exists(select 1 from jsonb_array_elements(rule->'days') x where jsonb_typeof(x)<>'number' or x::text::integer not between 1 and 7)
      or coalesce(rule->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(rule->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or (rule->>'start')>=(rule->>'end') or coalesce(rule->>'multiplier','') not in ('2','3')
    then raise exception 'Vérifiez les heures bonus'; end if;
  end loop;
  select * into before from fidelia.shops where id=p_shop for update;
  update fidelia.shops set welcome_stamps=(p_settings->>'welcome_stamps')::smallint, referral_stamps=(p_settings->>'referral_stamps')::smallint,
    birthday_stamps=(p_settings->>'birthday_stamps')::smallint, happy_hours=coalesce(p_settings->'happy_hours','[]'),
    review_url=nullif(p_settings->>'review_url',''), partner_offer=nullif(p_settings->>'partner_offer',''),
    latitude=(p_settings->>'latitude')::double precision, longitude=(p_settings->>'longitude')::double precision
    where id=p_shop returning * into after;
  if (before.review_url,before.partner_offer,before.latitude,before.longitude) is distinct from (after.review_url,after.partner_offer,after.latitude,after.longitude) then
    perform pg_advisory_xact_lock(1492026);
    with changed as (
      update fidelia.cards set wallet_tag=wallet_tag,updated_at=clock_timestamp() where shop_id=p_shop and archived_at is null returning id,version
    ) insert into fidelia.wallet_jobs(card_id,shop_id,version)
      select id,p_shop,version from changed on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0;
  end if;
end $$;

create function fidelia_private.wallet_notify(p_shop uuid,p_cards uuid[],p_message text) returns integer
language plpgsql set search_path='' as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(1492026);
  with changed as (
    update fidelia.cards set wallet_message=p_message,wallet_message_at=clock_timestamp(),wallet_tag=wallet_tag,updated_at=clock_timestamp()
    where shop_id=p_shop and id=any(p_cards) and archived_at is null returning id,version
  ), queued as (
    insert into fidelia.wallet_jobs(card_id,shop_id,version) select id,p_shop,version from changed
    on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0 returning 1
  ) select count(*) into n from queued;
  return n;
end $$;

create function fidelia.fidelia_wallet_targets(p_shop uuid,p_segment text,p_days smallint) returns setof uuid
language sql stable set search_path='' as $$
  select c.id from fidelia.cards c join fidelia.shops s on s.id=c.shop_id join fidelia.programs p on (p.shop_id,p.id)=(c.shop_id,c.program_id)
  where c.shop_id=p_shop and c.archived_at is null and not c.is_demo
    and not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(c.shop_id,c.id,'wallet'))
    and case p_segment when 'all' then true when 'near' then c.count=p.threshold-1 when 'reward' then c.reward_id is not null
      when 'absent' then (select max((m.occurred_at at time zone s.timezone)::date) from fidelia.movements m
        where m.shop_id=c.shop_id and m.card_id=c.id and m.kind='purchase' and not exists(select 1 from fidelia.movements u where u.reverse_id=m.id)
      ) <= (now() at time zone s.timezone)::date-p_days else false end
  limit 5000
$$;

create function fidelia.fidelia_wallet_broadcast(p_id uuid,p_actor uuid,p_shop uuid,p_segment text,p_days smallint,p_subject text,p_message text) returns integer
language plpgsql set search_path='' as $$
declare targets uuid[]; n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_shop::text,2));
  if not exists(select 1 from fidelia.staff where shop_id=p_shop and user_id=p_actor and (role='manager' or marketing)) then raise exception 'Accès refusé'; end if;
  if exists(select 1 from fidelia.campaigns where id=p_id and shop_id=p_shop) then return 0; end if;
  if not fidelia_private.billing_allows(p_shop,'campaign') then raise exception 'Abonnement requis pour les campagnes'; end if;
  if exists(select 1 from fidelia.shops where id=p_shop and last_broadcast_at>now()-interval '20 hours') then
    raise exception 'Campagne : une notification Wallet par jour au maximum'; end if;
  select array_agg(id) into targets from fidelia.fidelia_wallet_targets(p_shop,p_segment,p_days) id;
  if coalesce(array_length(targets,1),0)=0 then raise exception 'Campagne sans destinataire'; end if;
  insert into fidelia.campaigns(id,shop_id,actor,channel,segment,days,subject,message) values(p_id,p_shop,p_actor,'wallet',p_segment,p_days,p_subject,p_message);
  update fidelia.shops set last_broadcast_at=now() where id=p_shop;
  n := fidelia_private.wallet_notify(p_shop,targets,p_message);
  return n;
end $$;

create function fidelia.fidelia_run_automations(p_origin text) returns integer
language plpgsql set search_path='' as $$
declare a record; c record; total integer:=0; today date; campaign uuid; quota integer; used integer; message text; targets uuid[];
begin
  for a in select au.*,s.name,s.timezone,s.booking_url,s.email_quota,s.birthday_stamps from fidelia.automations au join fidelia.shops s on s.id=au.shop_id
    where au.enabled and not s.suspended and not s.is_demo and fidelia_private.billing_allows(s.id,'campaign') loop
    today := (now() at time zone a.timezone)::date;
    message := a.name||' : '||a.message||coalesce(E'\n\n'||a.booking_url,'');
    targets := '{}';
    campaign := md5(a.shop_id::text||a.kind||today::text)::uuid;
    if a.channel='email' then
      insert into fidelia.campaigns(id,shop_id,actor,channel,segment,days,subject,message)
        values(campaign,a.shop_id,null,'email','auto-'||a.kind,a.days,a.name||' · '||case a.kind when 'birthday' then 'Joyeux anniversaire' when 'near' then 'Votre cadeau approche' else 'Vous nous manquez' end,a.message)
        on conflict(id) do nothing;
      used := (select count(*) from fidelia.deliveries where shop_id=a.shop_id and channel='email' and state not in ('excluded','failed')
        and created_at>=date_trunc('month', now() at time zone a.timezone) at time zone a.timezone);
      quota := a.email_quota-used;
    end if;
    for c in
      with base as (
        select k.id,k.cycle_id,k.birth_month,k.birth_day,k.count,p.threshold,k.reward_id,
          (select max((m.occurred_at at time zone a.timezone)::date) from fidelia.movements m where m.shop_id=k.shop_id and m.card_id=k.id and m.kind='purchase'
            and not exists(select 1 from fidelia.movements u where u.reverse_id=m.id)) last_visit
        from fidelia.cards k join fidelia.programs p on (p.shop_id,p.id)=(k.shop_id,k.program_id)
        where k.shop_id=a.shop_id and k.archived_at is null and not k.is_demo
          and not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(k.shop_id,k.id,a.channel))
          and (a.channel='wallet' or exists(select 1 from fidelia.consent x where (x.shop_id,x.card_id,x.channel)=(k.shop_id,k.id,'email') and x.allowed))
      )
      select id, case a.kind when 'birthday' then extract(year from today)::text when 'near' then cycle_id::text else last_visit::text end period
      from base where case a.kind
        when 'birthday' then birth_month=extract(month from today) and birth_day=extract(day from today)
        when 'near' then count=threshold-1 and reward_id is null
        else last_visit is not null and last_visit<=today-a.days end
      limit 200
    loop
      if a.channel='email' and quota<=0 then exit; end if;
      insert into fidelia.automation_runs(shop_id,kind,card_id,period) values(a.shop_id,a.kind,c.id,c.period) on conflict do nothing;
      if not found then continue; end if;
      if a.kind='birthday' and a.birthday_stamps>0 then
        perform fidelia_private.apply(null,'Fidélia · anniversaire',a.shop_id,c.id,gen_random_uuid(),(select version from fidelia.cards where id=c.id),'bonus',a.birthday_stamps,'Anniversaire',null);
      end if;
      if a.channel='wallet' then targets := targets||c.id;
      else
        insert into fidelia.deliveries(shop_id,campaign_id,card_id,channel,body) values(a.shop_id,campaign,c.id,'email',message||E'\n\nRetrait : {{retrait}}')
          on conflict(campaign_id,card_id) do nothing;
        quota := quota-1;
      end if;
      total := total+1;
    end loop;
    if array_length(targets,1)>0 then perform fidelia_private.wallet_notify(a.shop_id,targets,a.message); end if;
  end loop;
  return total;
end $$;

create or replace function fidelia.fidelia_delivery_allowed(p_id uuid) returns boolean language sql stable set search_path='' as $$
  select coalesce((select fidelia_private.billing_allows(d.shop_id,'campaign') and c.allowed and not s.is_demo
    and not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(d.shop_id,d.card_id,d.channel))
    and (k.actor is null or exists(select 1 from fidelia.staff a where a.shop_id=d.shop_id and a.user_id=k.actor and (a.role='manager' or a.marketing)))
    from fidelia.deliveries d join fidelia.campaigns k on k.id=d.campaign_id
    join fidelia.shops s on s.id=d.shop_id join fidelia.consent c on (c.shop_id,c.card_id,c.channel)=(d.shop_id,d.card_id,d.channel)
    where d.id=p_id and d.state='sending'),false)
$$;

create function fidelia.fidelia_wallet_optout(p_card uuid) returns void language sql set search_path='' as $$
  insert into fidelia.marketing_exclusions(shop_id,card_id,channel,reason)
  select shop_id,id,'wallet','Retrait du membre' from fidelia.cards where id=p_card on conflict do nothing
$$;

create function fidelia.fidelia_insights(p_shop uuid) returns jsonb language sql stable set search_path='' as $$
  with shop as (select timezone zone,(now() at time zone timezone)::date today,is_demo from fidelia.shops where id=p_shop),
  paid as (
    select m.card_id,m.spend_cents,(m.occurred_at at time zone shop.zone)::date as day from fidelia.movements m cross join shop
    where m.shop_id=p_shop and m.kind='purchase' and not shop.is_demo and not exists(select 1 from fidelia.movements u where u.reverse_id=m.id)
  )
  select jsonb_build_object(
    'revenueToday',(select coalesce(sum(spend_cents),0) from paid where day=shop.today),
    'revenue30',(select coalesce(sum(spend_cents),0) from paid where day>shop.today-30),
    'basket30',(select coalesce(round(avg(spend_cents)),0) from paid where day>shop.today-30 and spend_cents is not null),
    'withAmount30',(select count(spend_cents) from paid where day>shop.today-30),
    'visits30',(select count(*) from paid where day>shop.today-30),
    'members',(select count(*) from fidelia.cards where shop_id=p_shop and archived_at is null and not is_demo),
    'referred',(select count(*) from fidelia.cards where shop_id=p_shop and referred_by is not null and archived_at is null),
    'referralsConverted',(select count(*) from fidelia.cards where shop_id=p_shop and referral_rewarded and archived_at is null),
    'birthdaysMonth',(select count(*) from fidelia.cards where shop_id=p_shop and archived_at is null and birth_month=extract(month from shop.today)),
    'top',(select coalesce(jsonb_agg(t order by t.spend desc, t.visits desc),'[]') from (
      select k.first_name first,k.last_name last,count(*) visits,coalesce(sum(p.spend_cents),0) spend from paid p
      join fidelia.cards k on k.id=p.card_id where p.day>shop.today-90 group by k.id,k.first_name,k.last_name
      order by coalesce(sum(p.spend_cents),0) desc,count(*) desc limit 5) t)
  ) from shop
$$;

create function fidelia.fidelia_stripe_plan(p_shop uuid,p_subscription text,p_created bigint,p_plan text) returns void language sql set search_path='' as $$
  update fidelia.billing set plan=p_plan where shop_id=p_shop and subscription=p_subscription and event_created=p_created and p_plan in ('essentiel','pro')
$$;
