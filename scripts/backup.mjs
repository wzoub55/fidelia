// Sauvegarde logique en lecture seule des deux schémas Fidélia.
import { spawn } from 'node:child_process'
import { mkdir, rename, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { required } from './config.mjs'

const directory = resolve(required('FIDELIA_BACKUP_DIR'))
const url = new URL(required('DATABASE_URL'))
const sslMode = url.searchParams.get('sslmode') ?? ({ require: 'require', verify: 'verify-full' })[process.env.DATABASE_SSL]
const execEnv = {
  ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432',
  PGDATABASE: decodeURIComponent(url.pathname.slice(1)), PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password), ...(sslMode ? { PGSSLMODE: sslMode } : {}),
}
delete execEnv.DATABASE_URL
const filename = join(directory, 'fidelia-' + new Date().toISOString().replace(/[:.]/g, '-') + '.dump')
const temporary = filename + '.partial'
try {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  process.umask(0o077)
  await new Promise((resolve, reject) => {
    const command = spawn('pg_dump', ['--no-password', '--format=custom', '--schema=fidelia', '--schema=fidelia_private', '--file=' + temporary], { env: execEnv, stdio: ['ignore', 'inherit', 'inherit'] })
    command.once('error', reject)
    command.once('exit', code => code === 0 ? resolve() : reject(new Error('pg_dump a échoué (code ' + code + ')')))
  })
  await rename(temporary, filename)
  console.log('Sauvegarde créée : ' + filename)
} catch (error) {
  await rm(temporary, { force: true }).catch(() => {})
  console.error(error.message)
  process.exitCode = 1
}
