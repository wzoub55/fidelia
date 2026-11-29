// Back up production read-only. Restore exclusively into a fresh, private drill cluster.
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdtemp, readFile, writeFile, appendFile, stat, rm, realpath, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { basename, dirname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { AwsClient } from 'aws4fetch'
import pg from 'pg'
import { databaseConfig, required } from './config.mjs'

const mode = process.argv[2] ?? 'cycle'
if (!['backup', 'drill', 'cycle'].includes(mode)) throw new Error('Choisir backup, drill ID ou cycle.')
const id = mode === 'drill' ? process.argv[3] : new Date().toISOString().replace(/[-:.]/g, '') + '-' + randomUUID()
if (!/^\d{8}T\d{9}Z-[a-f0-9-]{36}$/.test(id ?? '')) throw new Error('Identifiant de sauvegarde invalide.')
const signer = new AwsClient({ service: 's3', region: 'auto', accessKeyId: required('R2_ACCESS_KEY_ID'), secretAccessKey: required('R2_SECRET_ACCESS_KEY') })
const endpoint = new URL(required('R2_ENDPOINT'))
if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) throw new Error('R2 nécessite un endpoint HTTPS.')
const base = endpoint.origin + '/' + encodeURIComponent(required('R2_BUCKET_NAME')) + '/backups/rudia/' + id + '/'
const system = process.platform === 'win32'
const bin = name => process.env.RUDIA_PG_BIN ? join(process.env.RUDIA_PG_BIN, name + (system ? '.exe' : '')) : name
const safeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  ['PATH','SYSTEMROOT','WINDIR','COMSPEC','TEMP','TMP','TMPDIR','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','LANG','LD_LIBRARY_PATH','SYSTEMDRIVE','PATHEXT'].includes(key.toUpperCase())))
function run(name, args, env, capture = false) {
  return new Promise((accept, reject) => {
    const child = spawn(bin(name), args, { windowsHide: true, env: { ...safeEnv, ...env }, stdio: ['ignore', capture ? 'pipe' : 'ignore', 'pipe'] })
    let output = '', errors = ''
    child.stdout?.on('data', part => { output += part })
    child.stderr.on('data', part => { errors = (errors + part).slice(-3500) })
    child.once('error', reject)
    // On Windows the background server may retain a copy of pg_ctl's stderr pipe.
    child.once(name === 'pg_ctl' ? 'exit' : 'close', code => code === 0 ? accept(output.trim()) : reject(new Error(name + ' a échoué (' + code + '). ' + errors.replace(/postgres(?:ql)?:\/\/\S+/gi, '[connexion]'))))
  })
}
async function sha(file) {
  const hash = createHash('sha256')
  for await (const part of createReadStream(file)) hash.update(part)
  return hash.digest('hex')
}
async function put(name, file) {
  const headers = { 'x-amz-content-sha256': await sha(file), 'Content-Length': String((await stat(file)).size), 'Cache-Control': 'private, no-store' }
  const signed = await signer.sign(base + name, { method: 'PUT', headers })
  const response = await fetch(signed.url, { method: 'PUT', headers: signed.headers, body: createReadStream(file), duplex: 'half', redirect: 'error' })
  if (!response.ok) throw new Error('R2 PUT ' + name + ' HTTP ' + response.status)
}
async function get(name, file) {
  const response = await signer.fetch(base + name, { redirect: 'error' })
  if (!response.ok || !response.body) throw new Error('R2 GET ' + name + ' HTTP ' + response.status)
  await pipeline(Readable.fromWeb(response.body), createWriteStream(file, { flags: 'wx', mode: 0o600 }))
}
const inventory = await readFile(new URL('../deploy/recovery/inventory.sql', import.meta.url), 'utf8')
async function inspect(client) { return (await client.query(inventory)).rows[0].jsonb_build_object }
const temp = await realpath(tmpdir())
const work = await mkdtemp(join(temp, 'rudia-recovery-'))
const file = name => join(work, name)
const archive = file('archive.dump')
let clusterStarted = false
try {
  if (mode !== 'drill') {
    const config = databaseConfig()
    const url = new URL(config.connectionString)
    const source = new pg.Client({ ...config, connectionTimeoutMillis: 15000 })
    await source.connect()
    try {
      await source.query('begin isolation level repeatable read read only')
      const { snapshot, version } = (await source.query("select pg_export_snapshot() snapshot, current_setting('server_version') version")).rows[0]
      const expected = await inspect(source)
      const env = { PGHOST: url.hostname, PGPORT: url.port || '5432', PGDATABASE: decodeURIComponent(url.pathname.slice(1)), PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGOPTIONS: '-c default_transaction_read_only=on', PGCONNECT_TIMEOUT: '15' }
      const ssl = url.searchParams.get('sslmode') ?? ({ require: 'require', verify: 'verify-full' })[process.env.DATABASE_SSL]
      if (ssl) env.PGSSLMODE = ssl
      for (const key of ['sslrootcert','sslcert','sslkey']) if (url.searchParams.has(key)) env['PG' + key.toUpperCase()] = url.searchParams.get(key)
      await run('pg_dump', ['--no-password','--format=custom','--snapshot='+snapshot,'--schema=fidelia','--schema=fidelia_private','--file='+archive], env)
      await source.query('commit')
      await writeFile(file('manifest.json'), JSON.stringify({ id, sourceVersion: version, inventory: expected, sha256: await sha(archive) }), { mode: 0o600 })
    } finally { await source.end() }
    await put('archive.dump', archive)
    await put('manifest.json', file('manifest.json'))
    console.log('Archive distante : backups/rudia/' + id)
  }
  if (mode !== 'backup') {
    const downloaded = file('retrieved.dump')
    await get('manifest.json', file('retrieved.json'))
    await get('archive.dump', downloaded)
    const manifest = JSON.parse(await readFile(file('retrieved.json'), 'utf8'))
    if (manifest.id !== id || await sha(downloaded) !== manifest.sha256) throw new Error('Échec de vérification SHA-256.')
    const socket = createServer()
    await new Promise((ok, fail) => { socket.once('error', fail); socket.listen(0, '127.0.0.1', ok) })
    const port = socket.address().port
    await new Promise(ok => socket.close(ok))
    const password = randomBytes(36).toString('hex')
    const env = { PGHOST: '127.0.0.1', PGPORT: String(port), PGUSER: 'postgres', PGDATABASE: 'postgres', PGPASSWORD: password, PGCONNECT_TIMEOUT: '5', PGSSLMODE: 'disable' }
    const cluster = file('cluster')
    await writeFile(file('password'), password + '\n', { flag: 'wx', mode: 0o600 })
    await run('initdb', ['-D',cluster,'-U','postgres','--auth=scram-sha-256','--pwfile='+file('password'),'--locale=C','--encoding=UTF8'], env)
    await rm(file('password'))
    await appendFile(join(cluster,'postgresql.conf'), "\nport = "+port+"\nlisten_addresses = '127.0.0.1'\nunix_socket_directories = ''\n")
    try {
      await run('pg_ctl', ['-D',cluster,'-l',file('pg.log'),'-w','start'], env)
    } catch (error) {
      const log = await readFile(file('pg.log'), 'utf8').catch(() => '')
      throw new Error(error.message + '\n' + log.slice(-1800))
    }
    clusterStarted = true
    const drill = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres', ssl: false })
    await drill.connect()
    try {
      const metadata = (await drill.query("select current_setting('data_directory') folder, current_setting('server_version') version")).rows[0]
      if (await realpath(metadata.folder) !== await realpath(cluster)) throw new Error('Destination de reprise inattendue.')
      const start = Date.now()
      await run('pg_restore', ['--no-password','--exit-on-error','--single-transaction','--no-owner','--no-privileges','--dbname=postgres',downloaded], env)
      const actual = await inspect(drill)
      if (JSON.stringify(actual) !== JSON.stringify(manifest.inventory)) throw new Error('Inventaires source et restauration différents.')
      const receipt = { id, archiveSha256: manifest.sha256, sourceVersion: manifest.sourceVersion, restoreVersion: metadata.version, verifiedAt: new Date().toISOString(), restoreMs: Date.now()-start, inventoryMatches: true }
      await writeFile(file('receipt.json'), JSON.stringify(receipt, null, 2), { mode: 0o600 })
      await put('receipt.json', file('receipt.json'))
      console.log(JSON.stringify(receipt))
    } finally { await drill.end() }
  }
} finally {
  // Never erase a cluster until shutdown has been confirmed.
  const pidfile = file('cluster/postmaster.pid')
  if (clusterStarted || await access(pidfile).then(() => true, () => false)) await run('pg_ctl', ['-D',file('cluster'),'-m','fast','-w','stop'], {})
  const target = await realpath(work)
  if (dirname(target) !== temp || !basename(target).startsWith('rudia-recovery-')) throw new Error('Répertoire temporaire inattendu.')
  await rm(target, { recursive: true, force: true })
}
