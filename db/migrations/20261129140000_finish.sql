-- Finitions : parrainage annulable, expiration silencieuse des messages Wallet, confirmation Google,
-- purge des cartes jamais confirmées ni utilisées, SMS réservés aux adresses confirmées.

alter table fidelia.movements add column source_id uuid;
create index movements_source on fidelia.movements(shop_id,source_id) where source_id is not null;

drop function fidelia_private.apply(uuid,text,uuid,uuid,uuid,integer,text,smallint,text,integer);
create function fidelia_private.apply(actor uuid,label text,p_shop uuid,p_card uuid,p_key uuid,p_version integer,p_kind text,p_amount smallint,p_reason text,p_spend integer,p_source uuid default null) returns integer
language plpgsql security definer set search_path='' as $$
declare
  cfg fidelia.shops; c fidelia.cards; prior fidelia.movements; undone fidelia.movements; ref fidelia.cards; bonus fidelia.movements;
  lim smallint; n smallint; pgm uuid; cycle uuid; reward uuid; paper boolean; v integer; mult smallint:=1; rule jsonb; local timestamp; rewarded boolean; cancel_sponsor boolean:=false;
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

-- SMS : comme pour l’e-mail, seulement pour les membres dont l’adresse est confirmée (numéro non vérifiable sans OTP).
create or replace function fidelia.fidelia_targets(p_shop uuid,p_channel text,p_segment text,p_days smallint)
returns table(id uuid,phone text) language sql stable set search_path='' as $$
  select c.id,c.phone from fidelia.cards c
  join fidelia.shops s on s.id=c.shop_id
  join fidelia.programs p on (p.shop_id,p.id)=(c.shop_id,c.program_id)
  join fidelia.consent a on (a.shop_id,a.card_id)=(c.shop_id,c.id)
  where c.shop_id=p_shop and c.archived_at is null and not s.suspended and not s.is_demo and not c.is_demo and a.channel=p_channel and a.allowed
    and c.email_verified_at is not null and (p_channel<>'sms' or c.phone<>'')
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
  select coalesce((select fidelia_private.billing_allows(d.shop_id,'campaign') and c.allowed and not s.is_demo and k2.email_verified_at is not null
    and not exists(select 1 from fidelia.marketing_exclusions e where (e.shop_id,e.card_id,e.channel)=(d.shop_id,d.card_id,d.channel))
    and (k.actor is null or exists(select 1 from fidelia.staff a where a.shop_id=d.shop_id and a.user_id=k.actor and (a.role='manager' or a.marketing)))
    from fidelia.deliveries d join fidelia.campaigns k on k.id=d.campaign_id join fidelia.cards k2 on k2.id=d.card_id
    join fidelia.shops s on s.id=d.shop_id join fidelia.consent c on (c.shop_id,c.card_id,c.channel)=(d.shop_id,d.card_id,d.channel)
    where d.id=p_id and d.state='sending'),false)
$$;

-- Messages Wallet de plus de 7 jours : effacés sans notification (le pass n’a plus de changeMessage sur ce champ).
create function fidelia.fidelia_expire_wallet_messages() returns integer language plpgsql set search_path='' as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(1492026);
  with changed as (
    update fidelia.cards set wallet_message=null,wallet_tag=wallet_tag,updated_at=clock_timestamp()
    where wallet_message is not null and wallet_message_at<now()-interval '7 days' returning id,shop_id,version
  ), queued as (
    insert into fidelia.wallet_jobs(card_id,shop_id,version) select id,shop_id,version from changed
    on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0 returning 1
  ) select count(*) into n from queued;
  return n;
end $$;

-- Cartes créées avec une adresse jamais confirmée, sans Wallet ni passage depuis 30 jours : anonymisées.
create function fidelia.fidelia_purge_unverified() returns integer language plpgsql set search_path='' as $$
declare cid uuid; n integer:=0;
begin
  for cid in select c.id from fidelia.cards c where c.archived_at is null and c.email_verified_at is null and c.wallet_added_at is null
    and c.created_at<now()-interval '30 days'
    and not exists(select 1 from fidelia.movements m where m.card_id=c.id and m.kind in ('purchase','reward','paper'))
    limit 200
  loop
    perform fidelia.fidelia_privacy(cid,null,null,null,true);
    n:=n+1;
  end loop;
  return n;
end $$;
