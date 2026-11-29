import 'server-only'
import { connect } from 'node:http2'
import { createHash, timingSafeEqual, X509Certificate } from 'node:crypto'
import { importPKCS8, SignJWT } from 'jose'
import { PKPass } from 'passkit-generator'
import sharp from 'sharp'
import { origin, rows, rpc } from './db'
import { logoBytes } from './storage'
import { progressText, walletCard, type WalletCard } from './public'

export function walletAvailability() {
  const google = Boolean(process.env.GOOGLE_WALLET_ISSUER_ID && process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
  return {
    apple: Boolean(process.env.APPLE_PASS_TYPE_ID && process.env.APPLE_TEAM_ID && process.env.APPLE_WWDR && process.env.APPLE_SIGNER_CERT && process.env.APPLE_SIGNER_KEY),
    googlePublic: google && process.env.GOOGLE_WALLET_PUBLISHED === 'true',
  }
}
const pem = (value: string) => value.includes('-----BEGIN') ? value.replaceAll('\\n', '\n') : Buffer.from(value, 'base64').toString()
export function appleCertificateHealth() {
  if (!walletAvailability().apple) return 'unconfigured'
  try {
    const certificates = [process.env.APPLE_SIGNER_CERT!, process.env.APPLE_WWDR!].map(value => new X509Certificate(pem(value)))
    const now = Date.now()
    if (certificates.some(cert => new Date(cert.validFrom).getTime() > now)) return 'not-yet-valid'
    const expires = Math.min(...certificates.map(cert => new Date(cert.validTo).getTime()))
    if (expires <= now) return 'expired'
    return expires - now <= 30 * 86400_000 ? 'expiring' : 'valid'
  } catch {
    return 'invalid'
  }
}
function appleCertificates() {
  return { wwdr: pem(process.env.APPLE_WWDR!), signerCert: pem(process.env.APPLE_SIGNER_CERT!), signerKey: pem(process.env.APPLE_SIGNER_KEY!), signerKeyPassphrase: process.env.APPLE_KEY_PASSPHRASE || undefined }
}
export function matchSecret(a: string, b: string) {
  const first = Buffer.from(a)
  const second = Buffer.from(b)
  return first.length === second.length && timingSafeEqual(first, second)
}
export const cardBarcode = (card: WalletCard) => 'rudia:' + card.scan_token
export const referralLink = (card: Pick<WalletCard, 'referral_code' | 'shop'>) => origin() + '/inscription/' + card.shop.slug + '?parrain=' + card.referral_code
function xml(value: string) { return value.replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[x]!)) }
export function stampArt(color: string, count: number, threshold: number) {
  const cols = Math.min(Math.ceil((threshold + 1) / 2), 9)
  const rows = Math.ceil((threshold + 1) / cols)
  const dx = 680 / cols
  const dy = 208 / rows
  const r = Math.min(32, dx / 2 - 5, dy / 2 - 6)
  const stamps = Array.from({ length: threshold + 1 }, (_, n) => {
    const x = 64 + (n % cols + .5) * dx
    const y = 16 + (Math.floor(n / cols) + .5) * dy
    const gift = n === threshold
    const filled = n < count || gift && count === threshold
    const ink = filled ? '#3d266c' : '#fff'
    const symbol = gift ? '<path d="M-10 0h20v10h-20z M-12-5h24v5h-24z M0-5v15 M0-5c-15 0-7-11 0 0 7-11 15 0 0 0" fill="none" stroke="' + ink + '" stroke-width="2" />'
      : filled ? '<path d="M-9 0l6 6 12-12" fill="none" stroke="' + ink + '" stroke-width="3" stroke-linecap="round"/>' : ''
    return '<g transform="translate(' + x + ' ' + y + ')"><circle r="' + r + '" fill="' + (filled ? '#fff' : '#ffffff35') + '" stroke="#fff" stroke-width="1.5" />' + symbol + '</g>'
  }).join('')
  return sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 808 240" width="808" height="240"><rect width="808" height="240" fill="' + xml(color) + '"/>' + stamps + '</svg>')).png().toBuffer()
}
export async function logoArt(name: string, color: string, logo?: string | null, size = 160) {
  const generated = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="' + xml(color) + '" /><text x="80" y="109" font-size="73" font-family="sans-serif" font-weight="bold" text-anchor="middle" fill="white">' + xml(Array.from(name)[0]?.toUpperCase() ?? 'F') + '</text></svg>')
  let source = generated
  if (logo) {
    try { source = await sharp(await logoBytes(logo), { limitInputPixels: 4_000_000 }).resize(160, 160, { fit: 'cover' }).png().toBuffer() } catch { /* use shop initial */ }
  }
  return sharp(source).resize(size, size).png().toBuffer()
}
function shopProfileFields({ shop }: WalletCard) {
  return [
    { id: 'address', header: 'Adresse', body: shop.address },
    { id: 'hours', header: 'Horaires', body: shop.hours },
    { id: 'phone', header: 'Téléphone', body: shop.phone },
    { id: 'website', header: 'Site internet', body: shop.website },
    { id: 'instagram', header: 'Instagram', body: shop.instagram ? 'https://instagram.com/' + encodeURIComponent(shop.instagram) : null },
  ].flatMap(field => field.body ? [{ ...field, body: field.body }] : [])
}

export async function applePass(card: WalletCard) {
  const [icon, retina, strip, logo] = await Promise.all([
    logoArt(card.shop.name, card.shop.color, card.shop.logo, 29), logoArt(card.shop.name, card.shop.color, card.shop.logo, 58),
    stampArt(card.shop.color, card.count, card.program.threshold), logoArt(card.shop.name, card.shop.color, card.shop.logo, 112),
  ])
  const rgb = card.shop.color.slice(1).match(/.{2}/g)!.map(part => parseInt(part, 16)).join(', ')
  const [strip1x, strip2x, strip3x] = await Promise.all([1, 2, 3].map(scale => sharp(strip).resize(375 * scale, 144 * scale, { fit: 'contain', background: card.shop.color }).png().toBuffer()))
  const pass = new PKPass({ 'icon.png': icon, 'icon@2x.png': retina, 'logo@2x.png': logo, 'strip@2x.png': strip2x,
    'strip.png': strip1x, 'strip@3x.png': strip3x }, appleCertificates(), {
    formatVersion: 1, serialNumber: card.id, description: 'Carte de fidélité de ' + card.shop.name, organizationName: card.shop.name,
    passTypeIdentifier: process.env.APPLE_PASS_TYPE_ID!, teamIdentifier: process.env.APPLE_TEAM_ID!,
    logoText: card.shop.name, backgroundColor: 'rgb(' + rgb + ')', foregroundColor: 'rgb(255, 255, 255)', labelColor: 'rgb(242, 237, 255)',
    webServiceURL: origin() + '/api/wallet/apple/service', authenticationToken: card.apple_token,
    voided: card.shop.suspended || Boolean(card.archived_at),
  })
  pass.type = 'storeCard'
  pass.secondaryFields.push({ key: 'count', label: 'PASSAGES PAYÉS', value: card.count + '/' + card.program.threshold, changeMessage: 'Passages payés : %@' }, { key: 'first', label: 'MEMBRE', value: card.first_name })
  pass.auxiliaryFields.push({ key: 'reward', label: card.count === card.program.threshold ? 'CADEAU DISPONIBLE' : 'CADEAU', value: card.program.reward })
  // Un changement de valeur du champ « news » déclenche une notification sur l’écran verrouillé (gratuit).
  // Le champ existe dès l’ajout : Apple ne notifie qu’un changement de valeur, pas l’apparition d’un champ.
  // Sans message, le champ n’a pas de changeMessage : l’expiration d’un message (7 jours) ne notifie pas le client.
  pass.backFields.push(card.wallet_message ? { key: 'news', label: 'Message de ' + card.shop.name, value: card.wallet_message, changeMessage: '%@' } : { key: 'news', label: 'Message de ' + card.shop.name, value: 'Les nouvelles de ' + card.shop.name + ' s’afficheront ici.' })
  pass.backFields.push({ key: 'progress', label: 'Progression et récompense', value: progressText(card) + ' · ' + card.program.reward }, { key: 'purchase', label: 'Achat éligible', value: card.program.purchase })
  for (const field of shopProfileFields(card)) pass.backFields.push({ key: field.id, label: field.header, value: field.body })
  if (card.shop.referral_stamps > 0) pass.backFields.push({ key: 'referral', label: 'Parrainez un proche', value: 'Vous gagnez ' + card.shop.referral_stamps + ' tampon(s) à son premier achat : ' + referralLink(card) })
  if (card.shop.review_url) pass.backFields.push({ key: 'review', label: 'Votre avis compte', value: card.shop.review_url })
  if (card.partners.length) pass.backFields.push({ key: 'partners', label: 'Offres des commerces partenaires', value: card.partners.map(item => item.name + (item.offer ? ' : ' + item.offer : '')).join('\n') })
  pass.backFields.push({ key: 'recovery', label: 'Retrouver ma carte', value: origin() + '/inscription/' + card.shop.slug + '?mode=recuperer' })
  if (card.shop.latitude !== null && card.shop.longitude !== null) pass.setLocations({ latitude: card.shop.latitude, longitude: card.shop.longitude, relevantText: 'Présentez votre carte chez ' + card.shop.name })
  pass.setBarcodes({ message: cardBarcode(card), format: 'PKBarcodeFormatQR', messageEncoding: 'utf-8', altText: card.code })
  return pass.getAsBuffer()
}
function apns(push: string) {
  const certs = appleCertificates()
  return new Promise<{ status: number; reason?: string }>((resolve, reject) => {
    const socket = connect('https://api.push.apple.com', { cert: certs.signerCert, key: certs.signerKey, passphrase: certs.signerKeyPassphrase })
    const timeout = setTimeout(() => socket.destroy(new Error('Délai APNs dépassé')), 12000)
    socket.on('close', () => clearTimeout(timeout))
    socket.on('error', reject)
    const req = socket.request({ ':method': 'POST', ':path': '/3/device/' + encodeURIComponent(push), 'apns-topic': process.env.APPLE_PASS_TYPE_ID!, 'apns-push-type': 'background', 'apns-priority': '5', 'content-type': 'application/json' })
    let status = 0
    let contents = ''
    req.on('response', headers => { status = Number(headers[':status']) })
    req.on('data', data => { contents += data.toString() })
    req.on('error', error => { socket.destroy(); reject(error) })
    req.on('end', () => { socket.close(); try { resolve({ status, reason: contents ? JSON.parse(contents).reason : undefined }) } catch { reject(new Error('Réponse APNs invalide')) } })
    req.end('{}')
  })
}
async function notifyApple(card: WalletCard) {
  const delivery = await rows<{ device_id: string; push_token: string }>('select device_id,push_token from fidelia.wallet_registrations where card_id=$1', [card.id])
  const results = await Promise.all(delivery.map(async row => {
    const result = await apns(row.push_token)
    if (result.status === 410 || result.reason === 'BadDeviceToken') {
      await rows('delete from fidelia.wallet_registrations where device_id=$1 and push_token=$2', [row.device_id, row.push_token])
      return
    }
    if (result.status !== 200) throw new Error('APNs HTTP ' + result.status)
  }))
  return results.length
}
const googleBase = 'https://walletobjects.googleapis.com/walletobjects/v1'
const issuer = () => process.env.GOOGLE_WALLET_ISSUER_ID!
function googleCredentials() {
  const encoded = process.env.GOOGLE_SERVICE_ACCOUNT_JSON!
  const json = JSON.parse(encoded.startsWith('{') ? encoded : Buffer.from(encoded, 'base64').toString()) as { client_email: string; private_key: string }
  return { email: json.client_email, key: json.private_key }
}
let accessToken: { value: string; until: number } | undefined
async function googleToken() {
  if (accessToken && Date.now() < accessToken.until) return accessToken.value
  const creds = googleCredentials()
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/wallet_object.issuer' }).setProtectedHeader({ alg: 'RS256' })
    .setIssuer(creds.email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('1h').sign(await importPKCS8(creds.key, 'RS256'))
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error('Authentification Google Wallet HTTP ' + response.status)
  const data: { access_token: string; expires_in: number } = await response.json()
  accessToken = { value: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 }
  return data.access_token
}
function googleImage(uri: string, label: string) { return { sourceUri: { uri }, contentDescription: { defaultValue: { language: 'fr-FR', value: label } } } }
function googleRequest(path: string, method: string, token: string, data?: object) {
  return fetch(googleBase + '/' + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(12000) })
}
async function googleUpsert(collection: string, token: string, body: { id: string } & Record<string, unknown>, update: boolean) {
  const path = collection + '/' + body.id
  let response = await googleRequest(path, update ? 'PATCH' : 'GET', token, update ? body : undefined)
  if (response.status === 404) {
    response = await googleRequest(collection, 'POST', token, body)
    if (response.status === 409) response = await googleRequest(path, update ? 'PATCH' : 'GET', token, update ? body : undefined)
  }
  if (!response.ok) throw new Error('Google Wallet ' + collection + ' HTTP ' + response.status)
}
export async function syncGoogle(card: WalletCard, create = false) {
  const base = origin() + '/api/wallet/image/' + card.shop_id
  const classId = issuer() + '.shop_' + card.shop_id
  const objectId = issuer() + '.card_' + card.id
  const token = await googleToken()
  const brand = createHash('sha256').update(JSON.stringify([card.shop.name, card.shop.color, card.shop.logo])).digest('hex').slice(0, 16)
  const classPath = 'loyaltyClass/' + classId
  const programLogo = googleImage(base + '/logo?brand=' + brand, 'Logo de ' + card.shop.name)
  // Google appelle callbackOptions.url quand le client enregistre ou retire la carte.
  const branding = {
    issuerName: card.shop.name, programName: 'Fidélité · ' + card.shop.name, programLogo,
    hexBackgroundColor: card.shop.color, callbackOptions: { url: origin() + '/api/wallet/google/callback' },
  }
  const existing = await googleRequest(classPath, 'GET', token)
  if (existing.status === 404) {
    await googleUpsert('loyaltyClass', token, {
      ...branding, id: classId, reviewStatus: 'UNDER_REVIEW',
    }, false)
  } else {
    if (!existing.ok) throw new Error('Google Wallet loyaltyClass HTTP ' + existing.status)
    const current = await existing.json()
    if (current.issuerName !== branding.issuerName || current.programName !== branding.programName ||
        current.hexBackgroundColor !== branding.hexBackgroundColor || current.programLogo?.sourceUri?.uri !== programLogo.sourceUri.uri || current.callbackOptions?.url !== branding.callbackOptions.url) {
      const patched = await googleRequest(classPath, 'PATCH', token, { ...branding, reviewStatus: 'UNDER_REVIEW' })
      if (!patched.ok) throw new Error('Google Wallet branding HTTP ' + patched.status)
    }
  }
  const object = {
    id: objectId, classId, state: card.shop.suspended || card.archived_at ? 'INACTIVE' : 'ACTIVE', accountName: card.first_name, accountId: card.code,
    barcode: { type: 'QR_CODE', value: cardBarcode(card), alternateText: card.code },
    loyaltyPoints: { label: 'Achats', balance: { string: card.count + '/' + card.program.threshold } },
    heroImage: googleImage(base + '/' + card.program.id + '?count=' + card.count + '&brand=' + card.wallet_tag, 'Progression'),
    textModulesData: [{ id: 'reward', header: progressText(card), body: card.program.reward }, { id: 'purchase', header: 'Achat éligible', body: card.program.purchase },
      ...shopProfileFields(card).filter(field => field.id !== 'website' && field.id !== 'instagram'),
      ...card.partners.filter(item => item.offer).slice(0, 3).map((item, index) => ({ id: 'partner' + index, header: 'Partenaire · ' + item.name, body: item.offer }))],
    linksModuleData: { uris: [
      ...(card.shop.referral_stamps > 0 ? [{ id: 'referral', uri: referralLink(card), description: 'Parrainer un proche' }] : []),
      ...(card.shop.review_url ? [{ id: 'review', uri: card.shop.review_url, description: 'Laisser un avis' }] : []),
      ...(card.shop.website ? [{ id: 'website', uri: card.shop.website, description: 'Site internet' }] : []),
      ...(card.shop.instagram ? [{ id: 'instagram', uri: 'https://instagram.com/' + encodeURIComponent(card.shop.instagram), description: 'Instagram' }] : []),
      ...(card.shop.booking_url ? [{ id: 'booking', uri: card.shop.booking_url, description: 'Réserver ou commander' }] : []),
    ] },
    // Google limite les notifications ; un nouvel identifiant de message déclenche l’alerte.
    ...(card.wallet_message && card.wallet_message_at ? { messages: [{ id: 'msg_' + new Date(card.wallet_message_at).getTime(), header: card.shop.name, body: card.wallet_message, messageType: 'TEXT_AND_NOTIFY',
      displayInterval: { start: { date: new Date(card.wallet_message_at).toISOString() }, end: { date: new Date(new Date(card.wallet_message_at).getTime() + 7 * 86400000).toISOString() } } }] } : {}),
  }
  if (create) await googleUpsert('loyaltyObject', token, object, false)
  else {
    const response = await googleRequest('loyaltyObject/' + objectId, 'PATCH', token, object)
    if (!response.ok && response.status !== 404) throw new Error('Google Wallet synchronisation HTTP ' + response.status)
    // hasUsers confirme que la carte est réellement enregistrée dans un Google Wallet.
    if (response.ok && !card.wallet_added_at && (await response.json().catch(() => ({}))).hasUsers === true) await markWalletAdded(card.id)
  }
  return objectId
}
export const markWalletAdded = (card: string) => rows('update fidelia.cards set wallet_added_at=coalesce(wallet_added_at,now()) where id=$1', [card])
/** Interroge Google : l’objet de fidélité a-t-il au moins un utilisateur ? */
export async function googleHasUsers(card: string) {
  const response = await googleRequest('loyaltyObject/' + issuer() + '.card_' + card, 'GET', await googleToken())
  if (response.status === 404) return false
  if (!response.ok) throw new Error('État Google Wallet indisponible')
  return (await response.json()).hasUsers === true
}
export async function googlePass(card: WalletCard) {
  const id = await syncGoogle(card, true)
  const creds = googleCredentials()
  const signed = await new SignJWT({ typ: 'savetowallet', origins: [origin()], payload: { loyaltyObjects: [{ id }] } })
    .setProtectedHeader({ alg: 'RS256' }).setIssuer(creds.email).setAudience('google').setIssuedAt().sign(await importPKCS8(creds.key, 'RS256'))
  return 'https://pay.google.com/gp/v/save/' + signed
}
export async function runWalletJobs() {
  const active = walletAvailability()
  if (!active.apple && !active.googlePublic) return []
  const jobs = await rpc<{ card_id: string; lease: string; tag: number }>('fidelia_claim_wallet')
  return Promise.all(jobs.map(async job => {
    let error: string | null = null
    try {
      const card = await walletCard(job.card_id)
      if (card) {
        if (active.googlePublic) await syncGoogle(card)
        if (active.apple) await notifyApple(card)
      }
    } catch (cause) { error = cause instanceof Error ? cause.message.slice(0, 140) : 'Échec Wallet' }
    await rpc('fidelia_finish_wallet', { p_card: job.card_id, p_lease: job.lease, p_tag: job.tag, p_error: error })
    return !error
  }))
}
