// Diagnostic ponctuel et agrégé, sans coordonnées client ni modification du schéma.
import pg from 'pg'
import { databaseConfig } from './config.mjs'

const client = new pg.Client({ ...databaseConfig(), connectionTimeoutMillis: 8000 })
try {
  await client.connect()
  await client.query('begin read only')
  const { rows: [status] } = await client.query(`select
    (select ssl from pg_stat_ssl where pid=pg_backend_pid()) as tls_session,
    pg_has_role(current_user, (select nspowner from pg_namespace where nspname='fidelia'), 'USAGE') as droits_proprietaire,
    (select count(*) from fidelia.schema_migrations) as migrations_appliquees,
    (select count(*) from fidelia.shops where slug like 'demo-%' and not is_demo) as commerces_a_qualifier,
    (select updated_at from fidelia.settings where key='jobs_heartbeat') as dernier_signal_jobs,
    (select count(*) from pg_stat_activity where datname=current_database() and wait_event_type='Lock'
      and pid<>pg_backend_pid()) as attentes_verrou_visibles_base`)
  console.log(JSON.stringify(status, null, 2))
  await client.query('rollback')
} catch (error) {
  console.error('Diagnostic impossible (' + (error.code ?? error.name) + ').')
  process.exitCode = 1
} finally { await client.end().catch(() => {}) }
