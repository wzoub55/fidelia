-- Converti depuis la version Supabase : schéma fidelia, sans rôles PostgREST.
create schema if not exists fidelia_private;

create table fidelia.shops (
  id uuid primary key default gen_random_uuid(), name text not null check (char_length(name) between 2 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  color text not null default '#663aca' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  timezone text not null default 'Europe/Paris', logo text, booking_url text,
  suspended boolean not null default false, is_demo boolean not null default false,
  current_program uuid, created_at timestamptz not null default now()
);

create table fidelia.programs (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references fidelia.shops(id),
  threshold smallint not null check (threshold between 1 and 30),
  purchase text not null check (char_length(purchase) between 2 and 100),
  reward text not null check (char_length(reward) between 2 and 100),
  created_at timestamptz not null default now(), unique (shop_id,id)
);

alter table fidelia.shops add constraint current_program_fk foreign key (id,current_program) references fidelia.programs(shop_id,id);

create table fidelia.staff (
  shop_id uuid not null references fidelia.shops(id), user_id uuid not null references fidelia.users(id),
  email text not null, role text not null check (role in ('manager','seller')),
  paper boolean not null default false, marketing boolean not null default false,
  created_at timestamptz not null default now(), primary key (shop_id,user_id)
);

create index staff_by_user on fidelia.staff(user_id,shop_id);

create table fidelia.platform_admins (user_id uuid primary key references fidelia.users(id));

create table fidelia.invites (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references fidelia.shops(id),
  email text not null, role text not null check (role in ('manager','seller')),
  paper boolean not null default false, marketing boolean not null default false,
  expires_at timestamptz not null default now() + interval '7 days', unique(shop_id,email)
);

create index invites_email on fidelia.invites(email);

create table fidelia.cards (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references fidelia.shops(id),
  first_name text not null, last_name text not null, email text not null, phone text not null,
  code text not null default upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  scan_token uuid not null unique default gen_random_uuid(),
  apple_token uuid not null unique default gen_random_uuid(), program_id uuid not null,
  count smallint not null default 0 check(count between 0 and 30), version integer not null default 0,
  paper_used boolean not null default false, cycle_id uuid not null default gen_random_uuid(), reward_id uuid,
  is_demo boolean not null default false, archived_at timestamptz, created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(shop_id,id), unique(shop_id,email), unique(shop_id,code),
  constraint cards_program_fk foreign key (shop_id,program_id) references fidelia.programs(shop_id,id)
);

create table fidelia.movements (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null, card_id uuid not null,
  operation_key uuid not null, version integer not null, expected_version integer not null,
  kind text not null check(kind in ('purchase','reward','paper','reversal')),
  before_count smallint not null, after_count smallint not null,
  before_program uuid not null, before_cycle uuid not null, before_reward uuid, before_paper boolean not null,
  actor uuid not null references fidelia.users(id), actor_label text not null,
  reason text, amount smallint, reverse_id uuid unique,
  occurred_at timestamptz not null default now(),
  unique(shop_id,id), unique(shop_id,operation_key), unique(shop_id,card_id,id),
  foreign key(shop_id,card_id) references fidelia.cards(shop_id,id) on delete cascade,
  foreign key(shop_id,before_program) references fidelia.programs(shop_id,id),
  foreign key(shop_id,card_id,reverse_id) references fidelia.movements(shop_id,card_id,id)
);

create index movements_shop_recent on fidelia.movements(shop_id,occurred_at desc);

create index movements_card_version on fidelia.movements(shop_id,card_id,version desc);

create table fidelia.wallet_jobs (
  card_id uuid primary key, shop_id uuid not null, version integer not null,
  attempts integer not null default 0, next_at timestamptz not null default now(),
  lease uuid, lease_until timestamptz, last_error text,
  foreign key(shop_id,card_id) references fidelia.cards(shop_id,id) on delete cascade
);

create index wallet_jobs_due on fidelia.wallet_jobs(next_at);

create sequence fidelia.wallet_change_seq;

alter table fidelia.cards add column wallet_tag bigint not null default nextval('fidelia.wallet_change_seq');

create table fidelia.wallet_registrations (
  device_id text not null, card_id uuid not null, shop_id uuid not null, push_token text not null,
  primary key(device_id,card_id), foreign key(shop_id,card_id) references fidelia.cards(shop_id,id) on delete cascade
);

create index wallet_regs_by_card on fidelia.wallet_registrations(card_id);

create table fidelia.member_requests (
  hash text primary key, shop_id uuid not null references fidelia.shops(id), email text not null,
  enrollment jsonb, created_at timestamptz not null default now(), expires_at timestamptz not null
);

create index member_recovery_rate on fidelia.member_requests(shop_id,email,created_at desc);

create table fidelia.consent (
  shop_id uuid not null, card_id uuid not null, channel text not null check(channel in ('email','sms')),
  allowed boolean not null, wording text not null, at timestamptz not null default now(),
  primary key(shop_id,card_id,channel),
  foreign key(shop_id,card_id) references fidelia.cards(shop_id,id) on delete cascade
);

create table fidelia.consent_log (
  id bigint generated always as identity primary key, shop_id uuid not null, card_id uuid not null,
  channel text not null check(channel in ('email','sms')), allowed boolean not null, wording text not null,
  at timestamptz not null default now(), foreign key(shop_id,card_id) references fidelia.cards(shop_id,id) on delete cascade
);

create table fidelia.admin_audit (
  id bigint generated always as identity primary key, shop_id uuid not null references fidelia.shops(id),
  actor uuid not null references fidelia.users(id), action text not null, details jsonb not null default '{}', at timestamptz not null default now()
);

create function fidelia_private.has_shop(p_shop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from fidelia.staff s join fidelia.shops t on t.id=s.shop_id
    where s.shop_id=p_shop and s.user_id=fidelia_private.uid() and not t.suspended)
$$;

create function fidelia.create_fidelia_shop(p_actor uuid,p_email text,p_name text,p_slug text,p_zone text,p_template text,p_manager_email text default null,p_demo boolean default false) returns uuid
language plpgsql set search_path = '' as $$
declare v_shop uuid; v_program uuid;
begin
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_zone) then raise exception 'Fuseau horaire invalide'; end if;
  if (p_manager_email is not null or p_demo) and not exists(select 1 from fidelia.platform_admins where user_id=p_actor) then raise exception 'Accès refusé'; end if;
  insert into fidelia.shops(name,slug,timezone,is_demo) values(p_name,p_slug,p_zone,p_demo) returning id into v_shop;
  insert into fidelia.programs(shop_id,threshold,purchase,reward)
    values(v_shop,case when p_template='food' then 5 else 9 end,
      case when p_template='food' then 'Plat du jour' else 'Coupe de cheveux' end,
      case when p_template='food' then 'Un plat du jour offert' else 'Une coupe offerte' end)
    returning id into v_program;
  update fidelia.shops set current_program=v_program where id=v_shop;
  if p_manager_email is null then
    insert into fidelia.staff(shop_id,user_id,email,role,paper,marketing) values(v_shop,p_actor,p_email,'manager',true,true);
  else
    insert into fidelia.invites(shop_id,email,role,paper,marketing) values(v_shop,p_manager_email,'manager',true,true);
    insert into fidelia.admin_audit(shop_id,actor,action) values(v_shop,p_actor,'create_shop');
  end if;
  return v_shop;
end $$;

create function fidelia.accept_fidelia_invites(p_actor uuid,p_email text) returns void language sql set search_path = '' as $$
  with accepted as (delete from fidelia.invites where email=p_email and expires_at>now() returning *)
  insert into fidelia.staff(shop_id,user_id,email,role,paper,marketing)
  select shop_id,p_actor,email,role,paper,marketing from accepted on conflict(shop_id,user_id) do nothing
$$;

create function fidelia.update_fidelia_program(p_actor uuid,p_shop uuid,p_purchase text,p_reward text,p_threshold smallint,p_color text,p_logo text,p_booking text,p_zone text) returns void
language plpgsql set search_path = '' as $$
declare v_shop fidelia.shops; v_old fidelia.programs; v_program uuid;
begin
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_zone) then raise exception 'Fuseau horaire invalide'; end if;
  select * into v_shop from fidelia.shops where id=p_shop and not suspended for update;
  if not found or not exists(select 1 from fidelia.staff where shop_id=p_shop and user_id=p_actor and role='manager' for share) then raise exception 'Accès refusé'; end if;
  select * into v_old from fidelia.programs where id=v_shop.current_program;
  v_program := v_old.id;
  if (v_old.threshold,v_old.purchase,v_old.reward) is distinct from (p_threshold,p_purchase,p_reward) then
    insert into fidelia.programs(shop_id,threshold,purchase,reward) values(p_shop,p_threshold,p_purchase,p_reward) returning id into v_program;
  end if;
  update fidelia.shops set current_program=v_program,color=p_color,logo=p_logo,booking_url=p_booking,timezone=p_zone where id=p_shop;
  if (v_shop.color,v_shop.logo) is distinct from (p_color,p_logo) then
    perform pg_advisory_xact_lock(1492026);
    with changed as (
      update fidelia.cards set wallet_tag=nextval('fidelia.wallet_change_seq'),updated_at=clock_timestamp() where shop_id=p_shop returning id,version
    ) insert into fidelia.wallet_jobs(card_id,shop_id,version)
      select id,p_shop,version from changed on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0;
  end if;
end $$;

create function fidelia.fidelia_operate(p_shop uuid,p_card uuid,p_key uuid,p_version integer,p_kind text,p_amount smallint default null,p_reason text default null) returns integer
language plpgsql security invoker set search_path = '' as $$
declare actor uuid := fidelia_private.uid();
begin
  -- Invocation uses the private definer below through a scoped wrapper.
  return fidelia_private.operate(actor,p_shop,p_card,p_key,p_version,p_kind,p_amount,p_reason);
end $$;

create function fidelia_private.operate(actor uuid,p_shop uuid,p_card uuid,p_key uuid,p_version integer,p_kind text,p_amount smallint,p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  access fidelia.staff; cfg fidelia.shops; c fidelia.cards;
  prior fidelia.movements; undone fidelia.movements;
  lim smallint; n smallint; pgm uuid; cycle uuid; reward uuid; paper boolean; v integer;
begin
  if (p_kind in ('purchase','reward') and (p_reason is not null or p_amount is not null)) or (p_kind='reversal' and p_amount is not null) then raise exception 'Action inconnue'; end if;
  if actor is null or actor is distinct from fidelia_private.uid() then raise exception 'Accès refusé' using errcode='42501'; end if;
  select * into cfg from fidelia.shops where id=p_shop and not suspended for share;
  if not found then raise exception 'Accès refusé' using errcode='42501'; end if;
  select * into access from fidelia.staff where shop_id=p_shop and user_id=actor for share;
  if not found or (p_kind='paper' and not(access.paper or access.role='manager'))
    or (p_kind='reversal' and access.role<>'manager') then raise exception 'Accès refusé' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(1492026);
  select * into c from fidelia.cards where shop_id=p_shop and id=p_card and archived_at is null for update;
  if not found then raise exception 'Carte introuvable'; end if;

  select * into prior from fidelia.movements where shop_id=p_shop and operation_key=p_key;
  if found then
    if (prior.card_id,prior.kind,prior.expected_version,prior.amount,prior.reason) is distinct from
       (p_card,p_kind,p_version,p_amount,case when p_kind='paper' then 'Reprise papier' else p_reason end)
      then raise exception 'Cette confirmation appartient à une autre opération'; end if;
    return prior.version;
  end if;
  if c.version<>p_version then raise exception 'Carte actualisée par une autre caisse'; end if;

  select threshold into lim from fidelia.programs where shop_id=p_shop and id=c.program_id;
  n:=c.count; pgm:=c.program_id; cycle:=c.cycle_id; reward:=c.reward_id; paper:=c.paper_used;
  case p_kind
    when 'purchase' then
      if reward is not null then raise exception 'Un cadeau est déjà disponible'; end if;
      n:=n+1;
      if n=lim then reward:=gen_random_uuid(); end if;
    when 'reward' then
      if reward is null then raise exception 'Aucun cadeau disponible'; end if;
      n:=0; pgm:=cfg.current_program; cycle:=gen_random_uuid(); reward:=null;
    when 'paper' then
      if p_amount is null or p_amount<0 or p_amount>lim or paper or n<>0 or
       exists(select 1 from fidelia.movements m where m.shop_id=p_shop and m.card_id=p_card and m.kind in ('purchase','reward')
         and not exists(select 1 from fidelia.movements r where r.reverse_id=m.id))
      then raise exception 'La reprise papier est réservée à l’ouverture de la carte'; end if;
      n:=p_amount; paper:=true; p_reason:='Reprise papier';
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
  update fidelia.cards set count=n, program_id=pgm, cycle_id=cycle, reward_id=reward, paper_used=paper, version=v,
    updated_at=clock_timestamp(),wallet_tag=nextval('fidelia.wallet_change_seq') where id=c.id;
  insert into fidelia.movements(shop_id,card_id,operation_key,version,expected_version,kind,before_count,after_count,
    before_program,before_cycle,before_reward,before_paper,actor,actor_label,reason,amount,reverse_id)
    values(p_shop,p_card,p_key,v,p_version,p_kind,c.count,n,c.program_id,c.cycle_id,c.reward_id,c.paper_used,actor,access.email,p_reason,p_amount,undone.id);
  insert into fidelia.wallet_jobs(card_id,shop_id,version) values(p_card,p_shop,v)
    on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0;
  return v;
end $$;

create function fidelia.fidelia_metrics(p_shop uuid) returns jsonb language sql stable set search_path = '' as $$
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
    'eligible',(select count(*) from visits where first_day<=shop.today-45),
    'returning',(select count(*) from visits v where v.first_day<=shop.today-45 and exists(select 1 from effective e where e.card_id=v.card_id and e.kind='purchase' and e.day between v.first_day+1 and v.first_day+45)),
    'week',(select jsonb_agg(jsonb_build_object('day', (array['L','Ma','Me','J','V','S','D'])[extract(isodow from d)::integer],
      'total',(select count(*) from effective where kind='purchase' and day=d::date)) order by d)
      from generate_series((shop.today-6)::timestamp,shop.today::timestamp,interval '1 day') as dates(d))
  ) from shop
$$;

create function fidelia.fidelia_lookup(p_actor uuid,p_shop uuid,p_query text,p_filter text,p_exact boolean default false) returns setof uuid
language sql stable set search_path = '' as $$
  select c.id from fidelia.cards c join fidelia.programs p on (p.shop_id,p.id)=(c.shop_id,c.program_id)
  where c.shop_id=p_shop and c.archived_at is null and exists(select 1 from fidelia.staff s join fidelia.shops t on t.id=s.shop_id where s.user_id=p_actor and s.shop_id=p_shop and not t.suspended)
    and (p_filter='all' or (p_filter='reward' and c.count=p.threshold) or (p_filter='near' and c.count=p.threshold-1))
    and (case when p_exact then (c.id::text=p_query or c.scan_token::text=p_query or c.code=upper(p_query))
      else (p_query='' or position(lower(p_query) in lower(c.first_name||' '||c.last_name))>0 or position(lower(p_query) in c.email)>0 or c.code=upper(p_query)) end)
  order by c.created_at desc limit 100
$$;
