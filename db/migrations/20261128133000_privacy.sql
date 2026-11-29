-- Converti depuis la version Supabase : schéma fidelia, sans rôles PostgREST.
create function fidelia.fidelia_privacy(p_card uuid,p_first text,p_last text,p_phone text,p_delete boolean) returns boolean
language plpgsql set search_path='' as $$
declare c fidelia.cards; n int;
begin
  perform pg_advisory_xact_lock(1492026);
  select * into c from fidelia.cards where id=p_card and archived_at is null for update;
  if not found then return false; end if;
  if p_delete then
    delete from fidelia.member_requests where shop_id=c.shop_id and email=c.email;
    delete from fidelia.consent_log where card_id=p_card;
    delete from fidelia.marketing_exclusions where card_id=p_card;
    delete from fidelia.consent where card_id=p_card;
    with excluded as (
      update fidelia.deliveries set state='excluded',refunded=true,body='' where card_id=p_card and state='queued' and not refunded returning credits
    ) select coalesce(sum(credits),0) into n from excluded;
    if n>0 then update fidelia.billing set sms_credits=sms_credits+n where shop_id=c.shop_id; end if;
    update fidelia.deliveries set body='' where card_id=p_card;
    update fidelia.movements set reason=null where card_id=p_card and kind='reversal';
    update fidelia.cards set first_name='Membre',last_name='Anonymisé',email=p_card::text||'@invalid.example',
      phone='',scan_token=gen_random_uuid(),archived_at=clock_timestamp(),updated_at=clock_timestamp(),wallet_tag=wallet_tag,version=version+1
      where id=p_card returning * into c;
  else
    if c.phone<>p_phone then perform fidelia.fidelia_unsubscribe(p_card,'sms'); end if;
    update fidelia.cards set first_name=p_first,last_name=p_last,phone=p_phone,updated_at=clock_timestamp(),wallet_tag=wallet_tag,version=version+1
      where id=p_card returning * into c;
  end if;
  insert into fidelia.wallet_jobs(card_id,shop_id,version) values(c.id,c.shop_id,c.version)
    on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0;
  return true;
end $$;
