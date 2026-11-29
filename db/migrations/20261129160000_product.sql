-- Produit fini : lancement gratuit, connexion par code, profil du commerce, règles de validité,
-- campagnes programmées, notifications internes, gestion des clients par le commerce, fermeture d’un compte.

-- Réglages de la plateforme (modifiables depuis l’Administration).
create table fidelia.settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
insert into fidelia.settings(key,value) values('launch_free','true'::jsonb) on conflict do nothing;
create function fidelia_private.launch_free() returns boolean language sql stable set search_path='' as $$
  select coalesce((select value='true'::jsonb from fidelia.settings where key='launch_free'),false)
$$;
-- Offre de lancement : tout est ouvert (hors SMS, qui restent soumis aux crédits).
create or replace function fidelia_private.billing_allows(p_shop uuid,p_action text) returns boolean language sql stable set search_path='' as $$
 select coalesce((select case
  when s.suspended then false
  when p_action='expiry' or fidelia_private.launch_free() then true
  when (not s.billing_required and b.subscription is null) or s.is_demo then true
  when b.status not in ('unpaid','incomplete','incomplete_expired','paused') and b.paid_until>now() then true
  when p_action='reward' and b.paid_until+make_interval(days=>s.grace_days)>now() then true
  when p_action<>'campaign' and (select count(*) from fidelia.cards c where c.shop_id=s.id and c.archived_at is null)
    < s.free_members + case when p_action='member' then 0 else 1 end then true
  else false end from fidelia.shops s left join fidelia.billing b on b.shop_id=s.id where s.id=p_shop),false)
$$;

-- Connexion de l’équipe par code à 6 chiffres (utilisable dans l’application mobile).
alter table fidelia.login_tokens add column code_hash text, add column attempts smallint not null default 0;

-- Profil public du commerce et règles du programme.
alter table fidelia.shops
  add column address text check(char_length(address)<=160), add column phone text check(char_length(phone)<=30),
  add column hours text check(char_length(hours)<=300), add column website text check(website is null or website ~ '^https://'),
  add column instagram text check(char_length(instagram)<=60), add column contact_email text check(char_length(contact_email)<=254),
  add column min_interval_minutes smallint not null default 0 check(min_interval_minutes between 0 and 1440),
  add column stamps_validity_months smallint check(stamps_validity_months between 1 and 36),
  add column reward_validity_days smallint check(reward_validity_days between 7 and 365);
alter table fidelia.cards add column reward_at timestamptz;
update fidelia.cards set reward_at=updated_at where reward_id is not null and reward_at is null;
alter table fidelia.movements drop constraint movements_kind_check;
alter table fidelia.movements add constraint movements_kind_check check(kind in ('purchase','reward','paper','reversal','bonus','expiry'));

-- Campagnes programmées.
create table fidelia.scheduled_campaigns (
  id uuid primary key, shop_id uuid not null references fidelia.shops(id), actor uuid not null references fidelia.users(id),
  input jsonb not null, run_at timestamptz not null, state text not null default 'pending' check(state in ('pending','running','done','failed','canceled')),
  error text, lease uuid, lease_until timestamptz, created_at timestamptz not null default now()
);
create index scheduled_due on fidelia.scheduled_campaigns(state,run_at);

-- Notifications internes de l’équipe (cloche).
create table fidelia.notices (
  id bigint generated always as identity primary key, shop_id uuid not null references fidelia.shops(id), kind text not null,
  title text not null, body text not null default '', link text, created_at timestamptz not null default now()
);
create index notices_shop on fidelia.notices(shop_id,created_at desc);
create function fidelia_private.notice_reward() returns trigger language plpgsql set search_path='' as $$
begin
  insert into fidelia.notices(shop_id,kind,title,body,link)
  values(new.shop_id,'reward','Cadeau remis','Une récompense a été remise en caisse.','/?vue=activite');
  return new;
end $$;
create trigger notice_reward after insert on fidelia.movements
for each row when (new.kind='reward') execute function fidelia_private.notice_reward();
drop function if exists fidelia_private.has_shop(uuid);
create table fidelia.notice_reads (user_id uuid not null references fidelia.users(id), shop_id uuid not null references fidelia.shops(id), read_at timestamptz not null default now(), primary key(user_id,shop_id));

-- Limitation de débit partagée entre instances.
create table fidelia.rate_hits (key text not null, at timestamptz not null default now());
create index rate_hits_key on fidelia.rate_hits(key,at);
create function fidelia.fidelia_rate(p_key text,p_limit integer,p_seconds integer) returns boolean language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_key,7));
  if (select count(*) from fidelia.rate_hits where key=p_key and at>now()-make_interval(secs=>p_seconds))>=p_limit then return false; end if;
  insert into fidelia.rate_hits(key) values(p_key);
  return true;
end $$;

-- Cœur transactionnel : expiration, délai minimal entre deux passages, date d’obtention du cadeau.
create or replace function fidelia_private.apply(actor uuid,label text,p_shop uuid,p_card uuid,p_key uuid,p_version integer,p_kind text,p_amount smallint,p_reason text,p_spend integer,p_source uuid default null) returns integer
language plpgsql security definer set search_path='' as $$
declare
  cfg fidelia.shops; c fidelia.cards; prior fidelia.movements; undone fidelia.movements; ref fidelia.cards; bonus fidelia.movements;
  lim smallint; n smallint; pgm uuid; cycle uuid; reward uuid; paper boolean; v integer; mult smallint:=1; rule jsonb; local timestamp; rewarded boolean; cancel_sponsor boolean:=false; last_purchase timestamptz;
begin
  if (p_kind in ('purchase','reward') and (p_reason is not null or p_amount is not null)) or (p_kind='reversal' and p_amount is not null)
    or (p_kind='bonus' and (p_amount is null or p_amount<1 or p_reason is null)) or (p_kind='expiry' and (p_reason is null or p_amount is not null)) or (p_spend is not null and p_kind<>'purchase')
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
      -- Délai minimal entre deux passages d’une même carte (anti double tampon volontaire).
      if cfg.min_interval_minutes>0 then
        select max(m.occurred_at) into last_purchase from fidelia.movements m where m.shop_id=p_shop and m.card_id=p_card and m.kind='purchase'
          and not exists(select 1 from fidelia.movements r where r.reverse_id=m.id);
        if last_purchase>now()-make_interval(mins=>cfg.min_interval_minutes) then
          raise exception 'Passage déjà validé il y a moins de % minutes', cfg.min_interval_minutes; end if;
      end if;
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
    when 'expiry' then
      -- Tampons ou cadeau expirés : nouveau cycle selon le programme en vigueur.
      n:=0; reward:=null; cycle:=gen_random_uuid(); pgm:=cfg.current_program;
    when 'reversal' then
      if length(trim(coalesce(p_reason,''))) not between 3 and 250 then raise exception 'Saisissez un motif de correction'; end if;
      select m.* into undone from fidelia.movements m where m.shop_id=p_shop and m.card_id=p_card and m.kind<>'reversal'
        and not exists(select 1 from fidelia.movements r where r.reverse_id=m.id) order by m.version desc limit 1;
      if not found or undone.kind='expiry' then raise exception 'Aucun mouvement à corriger après une expiration'; end if;
      n:=undone.before_count; pgm:=undone.before_program; cycle:=undone.before_cycle; reward:=undone.before_reward; paper:=undone.before_paper;
      -- Achat déclencheur d’un parrainage : le bonus du parrain est annulé s’il est encore son dernier mouvement.
      if undone.kind='purchase' then
        select b.* into bonus from fidelia.movements b where b.shop_id=p_shop and b.source_id=undone.id and b.kind='bonus'
          and not exists(select 1 from fidelia.movements r where r.reverse_id=b.id);
        if found and bonus.id=(select m.id from fidelia.movements m where m.shop_id=p_shop and m.card_id=bonus.card_id and m.kind<>'reversal'
            and not exists(select 1 from fidelia.movements r where r.reverse_id=m.id) order by m.version desc limit 1) then
          cancel_sponsor := true; rewarded := false;
        end if;
      end if;
    else raise exception 'Action inconnue';
  end case;
  v:=c.version+1;
  update fidelia.cards set count=n, program_id=pgm, cycle_id=cycle, reward_id=reward, paper_used=paper, version=v, referral_rewarded=rewarded,
    reward_at=case when reward is null then null when c.reward_id is distinct from reward then now() else c.reward_at end,
    updated_at=clock_timestamp(),wallet_tag=nextval('fidelia.wallet_change_seq') where id=c.id;
  insert into fidelia.movements(shop_id,card_id,operation_key,version,expected_version,kind,before_count,after_count,
    before_program,before_cycle,before_reward,before_paper,actor,actor_label,reason,amount,reverse_id,spend_cents,source_id)
    values(p_shop,p_card,p_key,v,p_version,p_kind,c.count,n,c.program_id,c.cycle_id,c.reward_id,c.paper_used,actor,label,p_reason,p_amount,undone.id,p_spend,p_source);
  insert into fidelia.wallet_jobs(card_id,shop_id,version) values(p_card,p_shop,v)
    on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0;
  if cancel_sponsor then
    select * into ref from fidelia.cards where shop_id=p_shop and id=bonus.card_id and archived_at is null;
    if found then perform fidelia_private.apply(null,'Fidélia · parrainage',p_shop,ref.id,gen_random_uuid(),ref.version,'reversal',null,'Parrainage annulé : achat du filleul corrigé',null); end if;
  end if;
  -- Premier achat d’un filleul : le parrain reçoit son bonus une seule fois, lié à cet achat.
  if p_kind='purchase' and c.referred_by is not null and not c.referral_rewarded and cfg.referral_stamps>0 then
    select * into ref from fidelia.cards where shop_id=p_shop and id=c.referred_by and archived_at is null;
    if found then
      perform fidelia_private.apply(null,'Fidélia · parrainage',p_shop,ref.id,gen_random_uuid(),ref.version,'bonus',cfg.referral_stamps,'Parrainage de '||c.first_name,null,
        (select id from fidelia.movements where shop_id=p_shop and operation_key=p_key));
    end if;
  end if;
  return v;
end $$;


-- Expiration des tampons (inactivité) et des cadeaux, avec un message Wallet d’avertissement 7 jours avant.
create function fidelia.fidelia_expire_cards() returns integer language plpgsql set search_path='' as $$
declare r record; n integer:=0; warn uuid[];
begin
  for r in
    select c.id,c.shop_id,c.version,s.name,'stamps' as what,
      (select max(m.occurred_at) from fidelia.movements m where m.card_id=c.id and m.kind in ('purchase','paper','bonus'))+make_interval(months=>s.stamps_validity_months) as ends
    from fidelia.cards c join fidelia.shops s on s.id=c.shop_id
    where c.archived_at is null and not s.suspended and s.stamps_validity_months is not null and c.count>0 and c.reward_id is null
    union all
    select c.id,c.shop_id,c.version,s.name,'reward',c.reward_at+make_interval(days=>s.reward_validity_days)
    from fidelia.cards c join fidelia.shops s on s.id=c.shop_id
    where c.archived_at is null and not s.suspended and s.reward_validity_days is not null and c.reward_id is not null and c.reward_at is not null
  loop
    if r.ends is null then continue; end if;
    if r.ends<=now() then
      perform fidelia_private.apply(null,'Fidélia · expiration',r.shop_id,r.id,gen_random_uuid(),r.version,'expiry',null,
        case when r.what='stamps' then 'Tampons expirés après une longue absence' else 'Cadeau expiré' end,null);
      n:=n+1;
    elsif r.ends<=now()+interval '7 days' and exists(select 1 from fidelia.cards k where k.id=r.id and k.wallet_added_at is not null) then
      insert into fidelia.automation_runs(shop_id,kind,card_id,period) values(r.shop_id,'expiry-warn',r.id,r.ends::date::text) on conflict do nothing;
      if found then
        perform fidelia_private.wallet_notify(r.shop_id,array[r.id],case when r.what='stamps'
          then 'Vos tampons '||r.name||' expirent le '||to_char(r.ends,'DD/MM')||'. Passez nous voir pour les conserver !'
          else 'Votre cadeau '||r.name||' vous attend jusqu’au '||to_char(r.ends,'DD/MM')||'.' end);
      end if;
    end if;
  end loop;
  return n;
end $$;

-- Changement d’adresse e-mail par le membre : le lien envoyé à la nouvelle adresse confirme le changement.
create or replace function fidelia.fidelia_consume_member(p_hash text) returns uuid
language plpgsql set search_path='' as $$
declare req fidelia.member_requests; cid uuid;
begin
  select * into req from fidelia.member_requests where hash=p_hash and consumed_at is null and expires_at>now() for update;
  if not found then return null; end if;
  if not exists(select 1 from fidelia.shops where id=req.shop_id and not suspended) then return null; end if;
  update fidelia.member_requests set consumed_at=now(),enrollment=null where hash=p_hash;
  if req.enrollment ? 'change_card' then
    if exists(select 1 from fidelia.cards where shop_id=req.shop_id and email=req.email) then return null; end if;
    update fidelia.cards set email=req.email,email_verified_at=now(),updated_at=clock_timestamp()
      where id=(req.enrollment->>'change_card')::uuid and shop_id=req.shop_id and email=req.enrollment->>'previous_email' and archived_at is null returning id into cid;
    if cid is not null then perform fidelia.fidelia_unsubscribe(cid,'email'); end if;
    return cid;
  end if;
  update fidelia.cards set email_verified_at=coalesce(email_verified_at,now()) where shop_id=req.shop_id and email=req.email and archived_at is null returning id into cid;
  if cid is not null or req.enrollment is null then return cid; end if;
  return fidelia_private.create_card(req.shop_id,req.email,req.enrollment,true);
end $$;

-- Le gérant corrige les coordonnées d’un client (une nouvelle adresse redevient « à confirmer »).
create function fidelia.fidelia_staff_member(p_actor uuid,p_shop uuid,p_card uuid,p_first text,p_last text,p_phone text,p_email text) returns void
language plpgsql set search_path='' as $$
declare c fidelia.cards;
begin
  if not exists(select 1 from fidelia.staff where shop_id=p_shop and user_id=p_actor and role='manager') then raise exception 'Accès refusé'; end if;
  perform pg_advisory_xact_lock(1492026);
  select * into c from fidelia.cards where id=p_card and shop_id=p_shop and archived_at is null for update;
  if not found then raise exception 'Carte introuvable'; end if;
  if p_email<>c.email and exists(select 1 from fidelia.cards where shop_id=p_shop and email=p_email) then raise exception 'Vérifiez : cette adresse e-mail est déjà utilisée par une autre carte.'; end if;
  if p_email<>c.email then perform fidelia.fidelia_unsubscribe(p_card,'email'); end if;
  if p_phone<>c.phone then perform fidelia.fidelia_unsubscribe(p_card,'sms'); end if;
  update fidelia.cards set first_name=p_first,last_name=p_last,phone=p_phone,email=p_email,
    email_verified_at=case when p_email=c.email then c.email_verified_at end,wallet_tag=wallet_tag,updated_at=clock_timestamp(),version=version+1
    where id=p_card returning * into c;
  insert into fidelia.wallet_jobs(card_id,shop_id,version) values(c.id,c.shop_id,c.version)
    on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0;
end $$;

-- Fermeture d’un établissement par son gérant : cartes anonymisées, accès retirés, commerce suspendu.
create function fidelia.fidelia_close_shop(p_actor uuid,p_shop uuid) returns integer
language plpgsql set search_path='' as $$
declare cid uuid; n integer:=0;
begin
  if not exists(select 1 from fidelia.staff where shop_id=p_shop and user_id=p_actor and role='manager') then raise exception 'Accès refusé'; end if;
  perform 1 from fidelia.shops where id=p_shop and not suspended for update;
  if not found then raise exception 'Accès refusé'; end if;
  perform pg_advisory_xact_lock(1492026);
  for cid in select id from fidelia.cards where shop_id=p_shop and archived_at is null loop
    perform fidelia.fidelia_privacy(cid,null,null,null,true); n:=n+1;
  end loop;
  delete from fidelia.automations where shop_id=p_shop;
  delete from fidelia.partnerships where requester=p_shop or target=p_shop;
  delete from fidelia.invites where shop_id=p_shop;
  update fidelia.scheduled_campaigns set state='canceled',lease=null,lease_until=null where shop_id=p_shop and state in ('pending','running');
  update fidelia.shops set suspended=true,api_key_hash=null,logo=null,address=null,phone=null,contact_email=null,hours=null,website=null,instagram=null,booking_url=null,review_url=null,latitude=null,longitude=null where id=p_shop;
  insert into fidelia.admin_audit(shop_id,actor,action,details) values(p_shop,p_actor,'close_shop',jsonb_build_object('cards',n));
  delete from fidelia.staff where shop_id=p_shop;
  return n;
end $$;
