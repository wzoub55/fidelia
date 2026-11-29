-- Cohérence des parcours : carte instantanée, e-mail vérifié pour les offres, Wallet réellement installé,
-- relances à heure fixe, notifications du gérant et indicateurs par période.

alter table fidelia.cards add column email_verified_at timestamptz, add column wallet_added_at timestamptz;
-- Les cartes existantes ont été créées après ouverture du lien e-mail.
update fidelia.cards set email_verified_at=created_at where email_verified_at is null;
alter table fidelia.shops add column automation_hour smallint not null default 10 check(automation_hour between 0 and 23);
create table fidelia.manager_notices (
  shop_id uuid not null references fidelia.shops(id), kind text not null, period text not null,
  at timestamptz not null default now(), primary key(shop_id,kind,period)
);
create index movements_shop_kind on fidelia.movements(shop_id,kind,occurred_at);
create index cards_shop_created on fidelia.cards(shop_id,created_at);

-- Création d’une carte, partagée par l’inscription instantanée et le lien de vérification.
create function fidelia_private.create_card(p_shop uuid,p_email text,p_enrollment jsonb,p_verified boolean) returns uuid
language plpgsql set search_path='' as $$
declare shop fidelia.shops; cid uuid; ch text; allow boolean; wording text; sponsor uuid; m smallint; d smallint;
begin
  select * into shop from fidelia.shops where id=p_shop and not suspended for share;
  if not found then return null; end if;
  select id into sponsor from fidelia.cards where shop_id=shop.id and referral_code=lower(p_enrollment->>'ref') and archived_at is null and email<>p_email;
  m := nullif(p_enrollment->>'month','')::smallint; d := nullif(p_enrollment->>'day','')::smallint;
  if m is null or d is null then m:=null; d:=null; end if;
  insert into fidelia.cards(shop_id,first_name,last_name,email,phone,program_id,is_demo,birth_month,birth_day,referred_by,email_verified_at)
  values(shop.id,p_enrollment->>'first',coalesce(p_enrollment->>'last',''),p_email,coalesce(p_enrollment->>'phone',''),shop.current_program,shop.is_demo,m,d,sponsor,case when p_verified then now() end)
  on conflict(shop_id,email) do nothing returning id into cid;
  if cid is null then return null; end if;
  foreach ch in array array['email','sms'] loop
    allow := coalesce((p_enrollment->>ch)::boolean,false);
    wording := 'J’accepte de recevoir les offres de '||shop.name||case when ch='email' then ' par e-mail.' else ' par SMS.' end;
    insert into fidelia.consent(shop_id,card_id,channel,allowed,wording) values(shop.id,cid,ch,allow,wording);
    insert into fidelia.consent_log(shop_id,card_id,channel,allowed,wording) values(shop.id,cid,ch,allow,wording);
  end loop;
  if shop.welcome_stamps>0 then
    perform fidelia_private.apply(null,'Fidélia · bienvenue',shop.id,cid,gen_random_uuid(),0,'bonus',shop.welcome_stamps,'Bonus de bienvenue',null);
  end if;
  return cid;
end $$;

-- Inscription instantanée : la carte est utilisable tout de suite. Si l’adresse existe déjà, rien n’est révélé :
-- l’appelant envoie un lien de récupération.
create function fidelia.fidelia_enroll(p_shop uuid,p_email text,p_enrollment jsonb) returns uuid
language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_shop::text||p_email,0));
  if (select count(*) from fidelia.cards where shop_id=p_shop and created_at>now()-interval '1 hour')>=200 then
    raise exception 'Inscriptions temporairement limitées. Réessayez dans quelques minutes.'; end if;
  if exists(select 1 from fidelia.cards where shop_id=p_shop and email=p_email) then return null; end if;
  return fidelia_private.create_card(p_shop,p_email,p_enrollment,false);
end $$;

-- Le lien e-mail prouve la possession de l’adresse : il vérifie la carte existante ou la crée.
create or replace function fidelia.fidelia_consume_member(p_hash text) returns uuid
language plpgsql set search_path='' as $$
declare req fidelia.member_requests; cid uuid;
begin
  select * into req from fidelia.member_requests where hash=p_hash and consumed_at is null and expires_at>now() for update;
  if not found then return null; end if;
  if not exists(select 1 from fidelia.shops where id=req.shop_id and not suspended) then return null; end if;
  update fidelia.member_requests set consumed_at=now(),enrollment=null where hash=p_hash;
  update fidelia.cards set email_verified_at=coalesce(email_verified_at,now()) where shop_id=req.shop_id and email=req.email and archived_at is null returning id into cid;
  if cid is not null or req.enrollment is null then return cid; end if;
  return fidelia_private.create_card(req.shop_id,req.email,req.enrollment,true);
end $$;

-- Les offres par e-mail ne partent que vers des adresses vérifiées (double opt-in).
create or replace function fidelia.fidelia_targets(p_shop uuid,p_channel text,p_segment text,p_days smallint)
returns table(id uuid,phone text) language sql stable set search_path='' as $$
  select c.id,c.phone from fidelia.cards c
  join fidelia.shops s on s.id=c.shop_id
  join fidelia.programs p on (p.shop_id,p.id)=(c.shop_id,c.program_id)
  join fidelia.consent a on (a.shop_id,a.card_id)=(c.shop_id,c.id)
  where c.shop_id=p_shop and c.archived_at is null and not s.suspended and not s.is_demo and not c.is_demo and a.channel=p_channel and a.allowed
    and (p_channel<>'email' or c.email_verified_at is not null) and (p_channel<>'sms' or c.phone<>'')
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
create or replace function fidelia.fidelia_delivery_allowed(p_id uuid) returns boolean language sql stable set search_path='' as $$
  select coalesce((select fidelia_private.billing_allows(d.shop_id,'campaign') and c.allowed and not s.is_demo
    and (d.channel<>'email' or k2.email_verified_at is not null)
    and not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(d.shop_id,d.card_id,d.channel))
    and (k.actor is null or exists(select 1 from fidelia.staff a where a.shop_id=d.shop_id and a.user_id=k.actor and (a.role='manager' or a.marketing)))
    from fidelia.deliveries d join fidelia.campaigns k on k.id=d.campaign_id join fidelia.cards k2 on k2.id=d.card_id
    join fidelia.shops s on s.id=d.shop_id join fidelia.consent c on (c.shop_id,c.card_id,c.channel)=(d.shop_id,d.card_id,d.channel)
    where d.id=p_id and d.state='sending'),false)
$$;

-- Notifications Wallet : uniquement les cartes réellement ajoutées à un Wallet.
create or replace function fidelia.fidelia_wallet_targets(p_shop uuid,p_segment text,p_days smallint) returns setof uuid
language sql stable set search_path='' as $$
  select c.id from fidelia.cards c join fidelia.shops s on s.id=c.shop_id join fidelia.programs p on (p.shop_id,p.id)=(c.shop_id,c.program_id)
  where c.shop_id=p_shop and c.archived_at is null and not c.is_demo and c.wallet_added_at is not null
    and not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(c.shop_id,c.id,'wallet'))
    and case p_segment when 'all' then true when 'near' then c.count=p.threshold-1 when 'reward' then c.reward_id is not null
      when 'absent' then (select max((m.occurred_at at time zone s.timezone)::date) from fidelia.movements m
        where m.shop_id=c.shop_id and m.card_id=c.id and m.kind='purchase' and not exists(select 1 from fidelia.movements u where u.reverse_id=m.id)
      ) <= (now() at time zone s.timezone)::date-p_days else false end
  limit 5000
$$;

-- Relances : à partir de l’heure choisie par le commerce, bonus d’anniversaire accordé même sans canal joignable,
-- campagne e-mail créée seulement s’il y a au moins un destinataire.
create or replace function fidelia.fidelia_run_automations(p_origin text) returns integer
language plpgsql set search_path='' as $$
declare a record; c record; total integer:=0; today date; campaign uuid; created boolean; quota integer; message text; targets uuid[]; can_send boolean;
begin
  for a in select au.*,s.name,s.timezone,s.booking_url,s.email_quota,s.birthday_stamps,s.automation_hour from fidelia.automations au join fidelia.shops s on s.id=au.shop_id
    where au.enabled and not s.suspended and not s.is_demo and fidelia_private.billing_allows(s.id,'campaign')
      and extract(hour from now() at time zone s.timezone)>=s.automation_hour loop
    today := (now() at time zone a.timezone)::date;
    message := a.name||' : '||a.message||coalesce(E'\n\n'||a.booking_url,'');
    targets := '{}'; created := false;
    campaign := md5(a.shop_id::text||a.kind||today::text)::uuid;
    quota := a.email_quota-(select count(*) from fidelia.deliveries where shop_id=a.shop_id and channel='email' and state not in ('excluded','failed')
      and created_at>=date_trunc('month', now() at time zone a.timezone) at time zone a.timezone);
    for c in
      with base as (
        select k.id,k.cycle_id,k.birth_month,k.birth_day,k.count,p.threshold,k.reward_id,k.wallet_added_at,k.email_verified_at,
          (select max((m.occurred_at at time zone a.timezone)::date) from fidelia.movements m where m.shop_id=k.shop_id and m.card_id=k.id and m.kind='purchase'
            and not exists(select 1 from fidelia.movements u where u.reverse_id=m.id)) last_visit,
          not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(k.shop_id,k.id,a.channel)) and case a.channel
            when 'wallet' then k.wallet_added_at is not null
            else k.email_verified_at is not null and exists(select 1 from fidelia.consent x where (x.shop_id,x.card_id,x.channel)=(k.shop_id,k.id,'email') and x.allowed) end as reachable
        from fidelia.cards k join fidelia.programs p on (p.shop_id,p.id)=(k.shop_id,k.program_id)
        where k.shop_id=a.shop_id and k.archived_at is null and not k.is_demo
      )
      select id,reachable,case a.kind when 'birthday' then extract(year from today)::text when 'near' then cycle_id::text else last_visit::text end period
      from base where (reachable or a.kind='birthday') and case a.kind
        when 'birthday' then birth_month=extract(month from today) and birth_day=extract(day from today)
        when 'near' then count=threshold-1 and reward_id is null
        else last_visit is not null and last_visit<=today-a.days end
      limit 200
    loop
      can_send := c.reachable and not (a.channel='email' and quota<=0);
      if not can_send and a.kind<>'birthday' then continue; end if;
      insert into fidelia.automation_runs(shop_id,kind,card_id,period) values(a.shop_id,a.kind,c.id,c.period) on conflict do nothing;
      if not found then continue; end if;
      if a.kind='birthday' and a.birthday_stamps>0 then
        perform fidelia_private.apply(null,'Fidélia · anniversaire',a.shop_id,c.id,gen_random_uuid(),(select version from fidelia.cards where id=c.id),'bonus',a.birthday_stamps,'Anniversaire',null);
      end if;
      if can_send then
        if a.channel='wallet' then targets := targets||c.id;
        else
          if not created then
            insert into fidelia.campaigns(id,shop_id,actor,channel,segment,days,subject,message)
              values(campaign,a.shop_id,null,'email','auto-'||a.kind,a.days,a.name||' · '||case a.kind when 'birthday' then 'Joyeux anniversaire' when 'near' then 'Votre cadeau approche' else 'Vous nous manquez' end,a.message)
              on conflict(id) do nothing;
            created := true;
          end if;
          insert into fidelia.deliveries(shop_id,campaign_id,card_id,channel,body) values(a.shop_id,campaign,c.id,'email',message||E'\n\nRetrait : {{retrait}}')
            on conflict(campaign_id,card_id) do nothing;
          quota := quota-1;
        end if;
      end if;
      total := total+1;
    end loop;
    if array_length(targets,1)>0 then perform fidelia_private.wallet_notify(a.shop_id,targets,a.message); end if;
  end loop;
  return total;
end $$;

-- Indicateurs sur une période choisie (7, 30, 90 ou 365 jours).
drop function fidelia.fidelia_insights(uuid);
create function fidelia.fidelia_insights(p_shop uuid,p_days integer default 30) returns jsonb language sql stable set search_path='' as $$
  with shop as (select timezone zone,(now() at time zone timezone)::date today,is_demo from fidelia.shops where id=p_shop),
  paid as (
    select m.card_id,m.spend_cents,(m.occurred_at at time zone shop.zone)::date as day from fidelia.movements m cross join shop
    where m.shop_id=p_shop and m.kind='purchase' and not shop.is_demo and m.occurred_at>now()-make_interval(days=>greatest(p_days,90)+1)
      and not exists(select 1 from fidelia.movements u where u.reverse_id=m.id)
  )
  select jsonb_build_object(
    'days',p_days,
    'revenueToday',(select coalesce(sum(spend_cents),0) from paid where day=shop.today),
    'revenue',(select coalesce(sum(spend_cents),0) from paid where day>shop.today-p_days),
    'basket',(select coalesce(round(avg(spend_cents)),0) from paid where day>shop.today-p_days and spend_cents is not null),
    'withAmount',(select count(spend_cents) from paid where day>shop.today-p_days),
    'visits',(select count(*) from paid where day>shop.today-p_days),
    'newMembers',(select count(*) from fidelia.cards where shop_id=p_shop and archived_at is null and not is_demo and created_at>now()-make_interval(days=>p_days)),
    'members',(select count(*) from fidelia.cards where shop_id=p_shop and archived_at is null and not is_demo),
    'inWallet',(select count(*) from fidelia.cards where shop_id=p_shop and archived_at is null and not is_demo and wallet_added_at is not null),
    'referred',(select count(*) from fidelia.cards where shop_id=p_shop and referred_by is not null and archived_at is null),
    'referralsConverted',(select count(*) from fidelia.cards where shop_id=p_shop and referral_rewarded and archived_at is null),
    'birthdaysMonth',(select count(*) from fidelia.cards where shop_id=p_shop and archived_at is null and birth_month=extract(month from shop.today)),
    'top',(select coalesce(jsonb_agg(t order by t.spend desc, t.visits desc),'[]') from (
      select k.first_name as first,k.last_name as last,count(*) as visits,coalesce(sum(p.spend_cents),0) as spend from paid p
      join fidelia.cards k on k.id=p.card_id where p.day>shop.today-p_days group by k.id,k.first_name,k.last_name
      order by coalesce(sum(p.spend_cents),0) desc,count(*) desc limit 5) t)
  ) from shop
$$;
