alter table fidelia.shops add column email_marketing_approved boolean not null default false;

create index deliveries_email_global_month on fidelia.deliveries(created_at) where channel='email';

-- Un budget commun aux campagnes immédiates, programmées et automatiques.
-- Chaque destinataire réservé compte, même si le fournisseur refuse ensuite l’envoi.
create function fidelia_private.reserve_marketing_email() returns trigger
language plpgsql set search_path='' as $$
declare quota integer; zone text; approved boolean;
begin
  if new.channel<>'email' then return new; end if;
  perform pg_advisory_xact_lock(1492031);
  if exists(select 1 from fidelia.deliveries where campaign_id=new.campaign_id and card_id=new.card_id) then
    return null;
  end if;

  select email_quota,timezone,email_marketing_approved and not suspended
    into quota,zone,approved from fidelia.shops where id=new.shop_id;
  if not coalesce(approved,false) then return null; end if;

  if (select count(*) from fidelia.deliveries
      where shop_id=new.shop_id and channel='email' and created_at>=date_trunc('month',now(),zone))>=quota
     or (select count(*) from fidelia.deliveries
      where channel='email' and created_at>=date_trunc('month',now(),'UTC'))>=5000 then
    return null;
  end if;
  return new;
end $$;

create trigger reserve_marketing_email before insert on fidelia.deliveries
for each row execute function fidelia_private.reserve_marketing_email();

create function fidelia.rudia_approve_marketing(p_shop uuid,p_actor uuid,p_approved boolean) returns void
language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from fidelia.platform_admins where user_id=p_actor) then raise exception 'Accès refusé'; end if;
  update fidelia.shops set email_marketing_approved=p_approved where id=p_shop and email_marketing_approved is distinct from p_approved;
  if found then
    insert into fidelia.admin_audit(shop_id,actor,action,details)
    values(p_shop,p_actor,'email_marketing_approval',jsonb_build_object('approved',p_approved));
  end if;
end $$;

create or replace function fidelia.fidelia_queue(p_id uuid,p_actor uuid,p_shop uuid,p_channel text,p_segment text,p_days smallint,p_subject text,p_message text,p_recipients jsonb) returns integer
language plpgsql set search_path='' as $$
declare needed int; n int; queued int; balance int;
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
    if not exists(select 1 from fidelia.shops where id=p_shop and email_marketing_approved) then
      raise exception 'Campagne e-mail : validation du commerce requise';
    end if;
  elsif p_channel='sms' then
    if fidelia_private.launch_free() then raise exception 'SMS désactivés pendant le lancement gratuit'; end if;
    select sum(q.credits) into needed from jsonb_to_recordset(p_recipients) as q(credits integer);
    update fidelia.billing set sms_credits=sms_credits-needed where shop_id=p_shop and sms_credits>=needed returning sms_credits into balance;
    if not found then raise exception 'Crédits SMS insuffisants'; end if;
  else
    raise exception 'Campagne : canal invalide';
  end if;
  insert into fidelia.campaigns(id,shop_id,actor,channel,segment,days,subject,message)
    values(p_id,p_shop,p_actor,p_channel,p_segment,p_days,p_subject,p_message);
  insert into fidelia.deliveries(id,shop_id,campaign_id,card_id,channel,body,credits)
    select q.id,p_shop,p_id,q.card,p_channel,q.body,q.credits from jsonb_to_recordset(p_recipients) as q(id uuid,card uuid,body text,credits integer);
  get diagnostics queued = row_count;
  if queued<>n then raise exception 'Quota e-mail mensuel insuffisant'; end if;
  return n;
end $$;

create or replace function fidelia.fidelia_run_automations(p_origin text) returns integer
language plpgsql set search_path='' as $$
declare a record; c record; total integer:=0; today date; campaign uuid; created boolean; message text; targets uuid[]; can_send boolean; email_full boolean;
begin
  if not pg_try_advisory_xact_lock(1492032) then return 0; end if;
  for a in select au.*,s.name,s.timezone,s.booking_url,s.email_marketing_approved,s.birthday_stamps,s.automation_hour from fidelia.automations au join fidelia.shops s on s.id=au.shop_id
    where au.enabled and not s.suspended and not s.is_demo and fidelia_private.billing_allows(s.id,'campaign')
      and extract(hour from now() at time zone s.timezone)>=s.automation_hour loop
    today := (now() at time zone a.timezone)::date;
    message := a.name||' : '||a.message||coalesce(E'\n\n'||a.booking_url,'');
    targets := '{}'; created := false; email_full := false;
    campaign := md5(a.shop_id::text||a.kind||today::text)::uuid;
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
      can_send := c.reachable and (a.channel<>'email' or (a.email_marketing_approved and not email_full));
      if not can_send and a.kind<>'birthday' then continue; end if;
      insert into fidelia.automation_runs(shop_id,kind,card_id,period) values(a.shop_id,a.kind,c.id,c.period) on conflict do nothing;
      if not found then continue; end if;
      if a.kind='birthday' and a.birthday_stamps>0 then
        perform fidelia_private.apply(null,'Rudia · anniversaire',a.shop_id,c.id,gen_random_uuid(),(select version from fidelia.cards where id=c.id),'bonus',a.birthday_stamps,'Anniversaire',null);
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
          if not found then
            email_full := true;
            if a.kind<>'birthday' then
              delete from fidelia.automation_runs where shop_id=a.shop_id and kind=a.kind and card_id=c.id and period=c.period;
              exit;
            end if;
          end if;
        end if;
      end if;
      total := total+1;
    end loop;
    if array_length(targets,1)>0 then perform fidelia_private.wallet_notify(a.shop_id,targets,a.message); end if;
  end loop;
  return total;
end $$;

create or replace function fidelia.fidelia_delivery_allowed(p_id uuid) returns boolean language sql stable set search_path='' as $$
  select coalesce((select fidelia_private.billing_allows(d.shop_id,'campaign') and c.allowed and not s.is_demo and not s.suspended and k2.archived_at is null
    and (d.channel<>'sms' or not fidelia_private.launch_free())
    and (d.channel<>'email' or s.email_marketing_approved) and k2.email_verified_at is not null
    and not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(d.shop_id,d.card_id,d.channel))
    and (k.actor is null or exists(select 1 from fidelia.staff a where a.shop_id=d.shop_id and a.user_id=k.actor and (a.role='manager' or a.marketing)))
    from fidelia.deliveries d join fidelia.campaigns k on k.id=d.campaign_id join fidelia.cards k2 on k2.id=d.card_id
    join fidelia.shops s on s.id=d.shop_id join fidelia.consent c on (c.shop_id,c.card_id,c.channel)=(d.shop_id,d.card_id,d.channel)
    where d.id=p_id and d.state='sending'),false)
$$;

alter table fidelia.wallet_jobs add column failed_at timestamptz;

create or replace function fidelia.refresh_fidelia_job_tag() returns trigger language plpgsql set search_path='' as $$
begin
  new.tag:=nextval('fidelia.wallet_change_seq');
  new.failed_at:=null;
  new.last_error:=null;
  return new;
end $$;

create or replace function fidelia.fidelia_claim_wallet() returns setof fidelia.wallet_jobs
language plpgsql set search_path='' as $$
begin
  update fidelia.wallet_jobs set failed_at=now(),lease=null,lease_until=null,
    last_error=coalesce(last_error,'Traitement interrompu')
    where failed_at is null and attempts>=8 and (lease_until is null or lease_until<now());

  return query with picked as (
    select card_id from fidelia.wallet_jobs where failed_at is null and attempts<8
      and next_at<=now() and (lease_until is null or lease_until<now())
    order by next_at limit 8 for update skip locked
  )
  update fidelia.wallet_jobs j set lease=gen_random_uuid(),lease_until=now()+interval '3 minutes',attempts=attempts+1
  from picked where j.card_id=picked.card_id returning j.*;
end $$;

create or replace function fidelia.fidelia_finish_wallet(p_card uuid,p_lease uuid,p_tag bigint,p_error text) returns void
language plpgsql set search_path='' as $$
declare job fidelia.wallet_jobs;
begin
  select * into job from fidelia.wallet_jobs where card_id=p_card and lease=p_lease for update;
  if not found then return; end if;
  if job.tag<>p_tag then
    update fidelia.wallet_jobs set lease=null,lease_until=null,next_at=now() where card_id=p_card;
  elsif p_error is null then
    delete from fidelia.wallet_jobs where card_id=p_card;
  else
    update fidelia.wallet_jobs set lease=null,lease_until=null,last_error=left(p_error,200),
      failed_at=case when attempts>=8 then now() end,
      next_at=now()+make_interval(secs=>least(3600,15*power(2,least(attempts-1,8)))::double precision)
      where card_id=p_card;
  end if;
end $$;

create or replace function fidelia.fidelia_health() returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'walletPending',(select count(*) from fidelia.wallet_jobs where failed_at is null),
    'walletRetrying',(select count(*) from fidelia.wallet_jobs where failed_at is null and last_error is not null),
    'walletFailed',(select count(*) from fidelia.wallet_jobs where failed_at is not null),
    'walletOldest',(select min(next_at) from fidelia.wallet_jobs where failed_at is null),
    'deliveryPending',(select count(*) from fidelia.deliveries where state in ('queued','sending')),
    'deliveryUncertain',(select count(*) from fidelia.deliveries where state='uncertain'),
    'deliveryFailed',(select count(*) from fidelia.deliveries where state='failed' and created_at>=now()-interval '1 day'))
$$;
