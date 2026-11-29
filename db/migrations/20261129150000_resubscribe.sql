-- Le membre peut réactiver lui-même un canal : nouvel accord daté, avec son texte, dans le journal.
create function fidelia.fidelia_resubscribe(p_card uuid,p_channel text) returns void
language plpgsql set search_path='' as $$
declare c fidelia.cards; s fidelia.shops; wording text;
begin
  select * into c from fidelia.cards where id=p_card and archived_at is null;
  if not found then return; end if;
  if p_channel='wallet' then
    delete from fidelia.marketing_exclusions where card_id=p_card and channel='wallet';
    return;
  end if;
  if p_channel not in ('email','sms') then raise exception 'Action inconnue'; end if;
  if p_channel='sms' and c.phone='' then raise exception 'Vérifiez : ajoutez un numéro de téléphone dans « Mes données ».'; end if;
  select * into s from fidelia.shops where id=c.shop_id;
  wording := 'J’accepte de recevoir les offres de '||s.name||case when p_channel='email' then ' par e-mail.' else ' par SMS.' end;
  insert into fidelia.consent(shop_id,card_id,channel,allowed,wording) values(c.shop_id,c.id,p_channel,true,wording)
    on conflict(shop_id,card_id,channel) do update set allowed=true,wording=excluded.wording,at=now();
  insert into fidelia.consent_log(shop_id,card_id,channel,allowed,wording) values(c.shop_id,c.id,p_channel,true,wording);
  -- Une exclusion pour plainte ou adresse invalide reste en place ; seule une désinscription volontaire est levée.
  delete from fidelia.marketing_exclusions where card_id=p_card and channel=p_channel and reason in ('Retrait du membre','Retrait du consentement');
end $$;
