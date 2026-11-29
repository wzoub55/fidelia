-- Converti depuis la version Supabase : schéma fidelia, sans rôles PostgREST.
create function fidelia.fidelia_health() returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'walletPending',(select count(*) from fidelia.wallet_jobs),
    'walletRetrying',(select count(*) from fidelia.wallet_jobs where attempts>0),
    'walletOldest',(select min(next_at) from fidelia.wallet_jobs),
    'deliveryPending',(select count(*) from fidelia.deliveries where state in ('queued','sending')),
    'deliveryUncertain',(select count(*) from fidelia.deliveries where state='uncertain'),
    'deliveryFailed',(select count(*) from fidelia.deliveries where state='failed' and created_at>=now()-interval '1 day'))
$$;
