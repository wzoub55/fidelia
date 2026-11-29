// Sauvegarde logique en lecture seule des deux schémas de Rudia.
import { spawn } from 'node:child_process'
import { mkdir, rename, rm } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { required } from './config.mjs'

const directory = resolve(required('RUDIA_BACKUP_DIR', 'FIDELIA_BACKUP_DIR'))
const localOnly = process.argv.includes('--local-only')
const destination = localOnly ? null : required('RUDIA_BACKUP_S3_URI').replace(/\/+$/, '')
if (destination && !/^s3:\/\/[^/]+(?:\/[^?#]*)?$/.test(destination)) {
  throw new Error('RUDIA_BACKUP_S3_URI doit désigner un bucket S3 privé et son préfixe.')
}
const endpoint = process.env.RUDIA_BACKUP_S3_ENDPOINT?.trim()
if (!localOnly && endpoint && new URL(endpoint).protocol !== 'https:') throw new Error('Le stockage de sauvegarde doit utiliser HTTPS.')
const url = new URL(required('DATABASE_URL'))
const sslMode = url.searchParams.get('sslmode') ?? ({ require: 'require', verify: 'verify-full' })[process.env.DATABASE_SSL]
const execEnv = {
  ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432',
  PGDATABASE: decodeURIComponent(url.pathname.slice(1)), PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password), ...(sslMode ? { PGSSLMODE: sslMode } : {}),
}
delete execEnv.DATABASE_URL
const filename = join(directory, 'rudia-' + new Date().toISOString().replace(/[:.]/g, '-') + '.dump')
const temporary = filename + '.partial'
async function run(tool, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, options)
    child.once('error', reject)
    child.once('close', code => code === 0 ? resolve() : reject(new Error(tool + ' a échoué (code ' + code + ')')))
  })
}

try {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  process.umask(0o077)
  await run('pg_dump', ['--no-password', '--format=custom', '--schema=fidelia', '--schema=fidelia_private', '--file=' + temporary],
    { env: execEnv, stdio: ['ignore', 'inherit', 'inherit'] })
  await run('pg_restore', ['--list', temporary], { stdio: ['ignore', 'ignore', 'inherit'] })
  await rename(temporary, filename)
  console.log('Sauvegarde locale vérifiée : ' + filename)
  if (destination) {
    const target = destination + '/' + basename(filename)
    const env = { ...process.env }
    delete env.DATABASE_URL
    await run('aws', ['s3', 'cp', filename, target, '--only-show-errors', ...(endpoint ? ['--endpoint-url', endpoint] : [])],
      { env, stdio: ['ignore', 'inherit', 'inherit'] })
    console.log('Copie hors serveur effectuée.')
  }
} catch (error) {
  await rm(temporary, { force: true }).catch(() => {})
  console.error(error.message)
  process.exitCode = 1
}
