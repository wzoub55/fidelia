// Vérifie en lecture seule que la base répond et que le schéma Fidélia est à jour.
import { readdir } from 'node:fs/promises'
import pg from 'pg'
import { databaseConfig } from './config.mjs'

const client = new pg.Client({ ...databaseConfig(), connectionTimeoutMillis: 8000 })
try {
  await client.connect()
  const files = (await readdir(new URL('../db/migrations/', import.meta.url))).filter(file => file.endsWith('.sql'))
  const applied = new Set((await client.query("select name from fidelia.schema_migrations").catch(() => ({ rows: [] }))).rows.map(row => row.name))
  const missing = files.filter(file => !applied.has(file))
  if (missing.length) throw new Error('Migrations à appliquer (npm run db:migrate) : ' + missing.join(', '))
  for (const table of ['shops', 'cards', 'wallet_jobs', 'deliveries', 'automations']) await client.query('select 1 from fidelia.' + table + ' limit 1')
  console.log('Base accessible. Schéma Fidélia à jour (' + files.length + ' migrations).')
} catch (error) { console.error(error.message); process.exitCode = 1 } finally { await client.end().catch(() => {}) }
