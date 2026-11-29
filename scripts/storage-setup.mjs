// Vérifie le bucket R2 des logos et le crée s'il n'existe pas encore.
// npm run storage:setup
import { AwsClient } from 'aws4fetch'
import { createHash } from 'node:crypto'
import pg from 'pg'
import { databaseConfig, required } from './config.mjs'

try {
  const endpoint = required('R2_ENDPOINT').replace(/\/$/, '')
  const bucket = required('R2_BUCKET_NAME')
  const client = new AwsClient({ accessKeyId: required('R2_ACCESS_KEY_ID'), secretAccessKey: required('R2_SECRET_ACCESS_KEY'), service: 's3', region: 'auto' })
  const url = endpoint + '/' + encodeURIComponent(bucket)
  const head = await client.fetch(url, { method: 'HEAD' })
  if (head.status === 200) console.log('Bucket « ' + bucket + ' » déjà présent.')
  else if (head.status === 404) {
    const created = await client.fetch(url, { method: 'PUT' })
    if (!created.ok) throw new Error('Création du bucket refusée (HTTP ' + created.status + ') : ' + (await created.text()).slice(0, 300))
    console.log('Bucket « ' + bucket + ' » créé.')
  } else throw new Error('Accès au bucket impossible (HTTP ' + head.status + '). Vérifiez les droits du jeton R2.')
  const key = 'diagnostic/' + Date.now() + '.txt'
  const put = await client.fetch(url + '/' + key, { method: 'PUT', body: 'ok', headers: { 'Content-Type': 'text/plain' } })
  const get = await client.fetch(url + '/' + key)
  const removed = await client.fetch(url + '/' + key, { method: 'DELETE' })
  if (!put.ok || !get.ok || (await get.text()) !== 'ok' || !removed.ok) throw new Error('Écriture/lecture de test échouée (' + put.status + '/' + get.status + '/' + removed.status + ')')
  console.log('Écriture, lecture et suppression de test réussies.')
  // Migration des logos encore stockés en base (data URL) vers R2.
  const db = new pg.Client(databaseConfig())
  await db.connect()
  try {
    const legacy = (await db.query("select id,logo from fidelia.shops where logo like 'data:%'")).rows
    for (const shop of legacy) {
      const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i.exec(shop.logo)
      if (!match) continue
      const body = Buffer.from(match[2], 'base64')
      const key = 'logos/' + shop.id + '/' + createHash('sha256').update(body).digest('hex').slice(0, 16) + '.' + match[1].split('/')[1].replace('jpeg', 'jpg')
      const put = await client.fetch(url + '/' + key, { method: 'PUT', body, headers: { 'Content-Type': match[1].toLowerCase() } })
      if (!put.ok) throw new Error('Migration du logo ' + shop.id + ' : HTTP ' + put.status)
      await db.query('update fidelia.shops set logo=$2 where id=$1 and logo=$3', [shop.id, 'r2:' + key, shop.logo])
    }
    console.log(legacy.length + ' logo(s) migré(s) vers R2.')
  } finally { await db.end() }
} catch (error) { console.error(error.message); process.exitCode = 1 }
