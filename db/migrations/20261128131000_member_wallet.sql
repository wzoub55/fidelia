-- Converti depuis la version Supabase : schéma fidelia, sans rôles PostgREST.
alter table fidelia.member_requests add column consumed_at timestamptz;

alter table fidelia.wallet_jobs add column tag bigint not null default nextval('fidelia.wallet_change_seq');

create function fidelia.fidelia_wallet_tag() returns trigger language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(1492026);
  new.wallet_tag:=nextval('fidelia.wallet_change_seq');
  return new;
end $$;

create trigger fidelia_wallet_tag before insert or update of wallet_tag on fidelia.cards
for each row execute function fidelia.fidelia_wallet_tag();

create function fidelia.fidelia_suspend(p_shop uuid,p_actor uuid,p_suspend boolean) returns void
language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from fidelia.platform_admins where user_id=p_actor) then raise exception 'Accès refusé'; end if;
  update fidelia.shops set suspended=p_suspend where id=p_shop;
  if not found then raise exception 'Établissement introuvable'; end if;
  perform pg_advisory_xact_lock(1492026);
  with changed as (
    update fidelia.cards set wallet_tag=wallet_tag,updated_at=clock_timestamp() where shop_id=p_shop returning id,version
  ) insert into fidelia.wallet_jobs(card_id,shop_id,version)
    select id,p_shop,version from changed on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0;
  insert into fidelia.admin_audit(shop_id,actor,action) values(p_shop,p_actor,case when p_suspend then 'suspend' else 'reactivate' end);
end $$;

create function fidelia.fidelia_member_request(p_shop uuid,p_email text,p_hash text,p_enrollment jsonb) returns boolean
language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from fidelia.shops where id=p_shop and not suspended) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_shop::text||p_email,0));
  if (select count(*) from fidelia.member_requests where shop_id=p_shop and email=p_email and created_at>now()-interval '1 hour')>=3 then return false; end if;
  if p_enrollment is null and not exists(select 1 from fidelia.cards where shop_id=p_shop and email=p_email) then return false; end if;
  insert into fidelia.member_requests(hash,shop_id,email,enrollment,expires_at) values(p_hash,p_shop,p_email,p_enrollment,now()+interval '20 minutes');
  return true;
end $$;

create function fidelia.fidelia_consume_member(p_hash text) returns uuid
language plpgsql set search_path='' as $$
declare req fidelia.member_requests; shop fidelia.shops; cid uuid; ch text; allow boolean; wording text;
begin
  select * into req from fidelia.member_requests where hash=p_hash and consumed_at is null and expires_at>now() for update;
  if not found then return null; end if;
  select * into shop from fidelia.shops where id=req.shop_id and not suspended for share;
  if not found then return null; end if;
  update fidelia.member_requests set consumed_at=now(),enrollment=null where hash=p_hash;
  select id into cid from fidelia.cards where shop_id=req.shop_id and email=req.email;
  if cid is not null then return cid; end if;
  if req.enrollment is null then return null; end if;
  insert into fidelia.cards(shop_id,first_name,last_name,email,phone,program_id,is_demo)
  values(shop.id,req.enrollment->>'first',req.enrollment->>'last',req.email,req.enrollment->>'phone',shop.current_program,shop.is_demo)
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
  return cid;
end $$;

create function fidelia.fidelia_unsubscribe(p_card uuid,p_channel text) returns void
language plpgsql set search_path='' as $$
begin
  with changed as (
    update fidelia.consent set allowed=false,at=now(),wording='Retrait du consentement'
    where card_id=p_card and channel=p_channel and allowed returning *
  ) insert into fidelia.consent_log(shop_id,card_id,channel,allowed,wording)
  select shop_id,card_id,channel,false,wording from changed;
end $$;

create function fidelia.refresh_fidelia_job_tag() returns trigger language plpgsql set search_path='' as $$
begin
  new.tag:=nextval('fidelia.wallet_change_seq');
  return new;
end $$;

create trigger wallet_jobs_refresh_tag before update of version on fidelia.wallet_jobs for each row execute function fidelia.refresh_fidelia_job_tag();

create function fidelia.fidelia_claim_wallet() returns setof fidelia.wallet_jobs language sql set search_path='' as $$
  with picked as (
    select card_id from fidelia.wallet_jobs where next_at<=now() and (lease_until is null or lease_until<now())
    order by next_at limit 8 for update skip locked
  )
  update fidelia.wallet_jobs j set lease=gen_random_uuid(),lease_until=now()+interval '3 minutes'
  from picked where j.card_id=picked.card_id returning j.*
$$;

create function fidelia.fidelia_finish_wallet(p_card uuid,p_lease uuid,p_tag bigint,p_error text) returns void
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
    update fidelia.wallet_jobs set lease=null,lease_until=null,attempts=attempts+1,last_error=left(p_error,200),
      next_at=now()+make_interval(secs=>least(3600,15*power(2,least(attempts,8)))::double precision)
      where card_id=p_card;
  end if;
end $$;
