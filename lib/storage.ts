import 'server-only'
import { createHash } from 'node:crypto'
import { AwsClient } from 'aws4fetch'

// Stockage des logos sur Cloudflare R2 (API S3). Le bucket reste privé : le serveur sert les images.
// La colonne shops.logo contient « r2:<clé> » (ou une ancienne image data:… en base64).
const clean = (value?: string) => value?.trim().replace(/^["']|["']$/g, '') ?? ''
export const storageEnabled = () => Boolean(clean(process.env.R2_ENDPOINT) && clean(process.env.R2_ACCESS_KEY_ID) && clean(process.env.R2_SECRET_ACCESS_KEY) && clean(process.env.R2_BUCKET_NAME))
let client: AwsClient | undefined
function bucketUrl(key: string) {
  client ??= new AwsClient({ accessKeyId: clean(process.env.R2_ACCESS_KEY_ID), secretAccessKey: clean(process.env.R2_SECRET_ACCESS_KEY), service: 's3', region: 'auto' })
  return clean(process.env.R2_ENDPOINT).replace(/\/$/, '') + '/' + encodeURIComponent(clean(process.env.R2_BUCKET_NAME)) + '/' + key.split('/').map(encodeURIComponent).join('/')
}
export async function putObject(key: string, body: Buffer, contentType: string) {
  const url = bucketUrl(key)
  const response = await client!.fetch(url, { method: 'PUT', body: new Uint8Array(body), headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=31536000, immutable' }, signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Stockage : envoi refusé (HTTP ' + response.status + ')')
}
export async function getObject(key: string) {
  const url = bucketUrl(key)
  const response = await client!.fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Stockage : lecture impossible (HTTP ' + response.status + ')')
  return Buffer.from(await response.arrayBuffer())
}
/** Enregistre un logo envoyé en data URL et renvoie la référence à mettre dans shops.logo. */
export async function storeLogo(shop: string, dataUrl: string) {
  if (!storageEnabled()) return dataUrl
  const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i.exec(dataUrl)
  if (!match) throw new Error('Vérifiez le format du logo.')
  const body = Buffer.from(match[2], 'base64')
  const key = 'logos/' + shop + '/' + createHash('sha256').update(body).digest('hex').slice(0, 16) + '.' + match[1].split('/')[1].replace('jpeg', 'jpg')
  await putObject(key, body, match[1].toLowerCase())
  return 'r2:' + key
}
/** Contenu binaire d’un logo, quel que soit son mode de stockage. */
export async function logoBytes(logo: string) {
  if (logo.startsWith('r2:')) return getObject(logo.slice(3))
  return Buffer.from(logo.slice(logo.indexOf(',') + 1), 'base64')
}
