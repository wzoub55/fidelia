// Applique db/migrations/*.sql dans l’ordre, une transaction par fichier.
// npm run db:migrate -- --dry-run  → exécute tout puis annule (aucune modification).
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import { databaseConfig } from './config.mjs'

const dry = process.argv.includes('--dry-run')
const folder = new URL('../db/migrations/', import.meta.url)
const client = new pg.Client(databaseConfig())
try {
  await client.connect()
  await client.query('begin')
  await client.query('select pg_advisory_xact_lock(1492027)')
  await client.query('create schema if not exists fidelia')
  await client.query('create table if not exists fidelia.schema_migrations (name text primary key, applied_at timestamptz not null default now())')
  const done = new Set((await client.query('select name from fidelia.schema_migrations')).rows.map(row => row.name))
  const files = (await readdir(folder)).filter(file => file.endsWith('.sql')).sort()
  let applied = 0
  for (const file of files) {
    if (done.has(file)) continue
    await client.query('savepoint migration')
    try {
      await client.query(await readFile(new URL(file, folder), 'utf8'))
      await client.query('insert into fidelia.schema_migrations(name) values ($1)', [file])
      await client.query('release savepoint migration')
    } catch (error) {
      throw new Error(file + ' : ' + error.message + (error.position ? ' (position ' + error.position + ')' : ''))
    }
    console.log((dry ? 'Vérifiée  ' : 'Appliquée ') + file); applied++
  }
  await client.query(dry ? 'rollback' : 'commit')
  console.log(applied ? (dry ? 'Essai réussi, aucune modification conservée.' : applied + ' migration(s) appliquée(s).') : 'Base déjà à jour.')
} catch (error) {
  await client.query('rollback').catch(() => {})
  console.error(error.message); process.exitCode = 1
} finally { await client.end().catch(() => {}) }
