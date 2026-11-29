import 'server-only'
import { createHash } from 'node:crypto'
import { AwsClient } from 'aws4fetch'
import sharp from 'sharp'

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
  if (!/^logos\/[a-zA-Z0-9_-]+\/[a-f0-9]{16}\.(?:png|jpe?g|webp)$/.test(key)) throw new Error('Référence de logo invalide.')
  const url = bucketUrl(key)
  const response = await client!.fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Stockage : lecture impossible (HTTP ' + response.status + ')')
  return Buffer.from(await response.arrayBuffer())
}
/** Enregistre un logo envoyé en data URL et renvoie la référence à mettre dans shops.logo. */
export async function storeLogo(shop: string, dataUrl: string) {
  const match = /^data:image\/(png|jpeg|webp);base64,([a-z0-9+/=]+)$/i.exec(dataUrl)
  if (!match || dataUrl.length > 100_000) throw new Error('Vérifiez le format du logo.')
  const input = Buffer.from(match[2], 'base64')
  const bytes = input.subarray(0, 12)
  const format = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'png'
    : bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'jpeg'
    : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'webp'
    : null
  if (format !== match[1].toLowerCase()) throw new Error('Vérifiez le format du logo.')
  let image: Buffer
  try {
    image = await sharp(input, { limitInputPixels: 4_000_000 }).rotate()
      .resize(384, 384, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()
  } catch {
    throw new Error('Vérifiez le format et les dimensions du logo.')
  }
  if (!storageEnabled()) return 'data:image/webp;base64,' + image.toString('base64')
  const key = 'logos/' + shop + '/' + createHash('sha256').update(image).digest('hex').slice(0, 16) + '.webp'
  await putObject(key, image, 'image/webp')
  return 'r2:' + key
}
/** Contenu binaire d’un logo, quel que soit son mode de stockage. */
export async function logoBytes(logo: string) {
  if (logo.startsWith('r2:')) return getObject(logo.slice(3))
  return Buffer.from(logo.slice(logo.indexOf(',') + 1), 'base64')
}
