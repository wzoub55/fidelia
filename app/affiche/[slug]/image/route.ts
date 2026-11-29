import { cardInk } from '@/lib/card-contrast'
import QRCode from 'qrcode'
import sharp from 'sharp'
import { origin, row } from '@/lib/db'
import { publicShop } from '@/lib/public'
import { logoArt } from '@/lib/wallet'
import { limitPublicImages, renderedPublicImage } from '@/lib/public-images'


// Affiche A5 en image (1240 × 1748 px, 212 dpi) : téléchargeable et partageable depuis un téléphone.
const xml = (value: string) => value.replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[x]!))
function wrap(text: string, max: number) {
  const lines: string[] = []
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1]
    if (last && (last + ' ' + word).length <= max) lines[lines.length - 1] = last + ' ' + word
    else lines.push(word)
  }
  return lines.slice(0, 3)
}
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const limited = limitPublicImages(request, 'poster')
  if (limited) return limited
  const { slug } = await params
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) return new Response(null, { status: 404 })
  const shop = await publicShop(slug)
  if (!shop) return new Response(null, { status: 404 })
  const url = origin() + '/inscription/' + shop.slug
  const logoRef = shop.logo ? await rawLogo(shop.id) : null
  return renderedPublicImage(request, ['poster-v3', url, shop.name, shop.color, logoRef, shop.welcome_stamps,
    shop.program.reward, shop.program.purchase, shop.program.threshold], async () => {
    const [qr, logo] = await Promise.all([
      QRCode.toBuffer(url, { width: 620, margin: 4, errorCorrectionLevel: 'M' }),
      logoArt(shop.name, shop.color, logoRef, 200),
    ])
    const reward = wrap(shop.program.reward, 34)
    const purchase = wrap('Après ' + shop.program.threshold + (shop.program.threshold === 1 ? ' achat · ' : ' achats · ') + shop.program.purchase.toLowerCase(), 56)
    const nameSize = Math.min(52, Math.floor(1800 / shop.name.length))
    const color = /^#[0-9a-f]{6}$/i.test(shop.color) ? shop.color : '#663aca'
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1748" viewBox="0 0 1240 1748">
      <rect width="1240" height="1748" fill="#ffffff"/>
      <rect x="40" y="40" width="1160" height="1668" rx="56" fill="none" stroke="${color}" stroke-width="8"/>
      <rect x="40" y="40" width="1160" height="700" rx="56" fill="${color}"/>
      <rect x="494" y="67" width="252" height="252" rx="32" fill="#ffffff"/>
      <text x="620" y="378" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="${nameSize}" font-weight="bold" fill="${cardInk(color)}">${xml(shop.name)}</text>
      <text x="620" y="433" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="29" letter-spacing="4" fill="${cardInk(color)}">CARTE DE FIDÉLITÉ</text>
      ${reward.map((line, index) => `<text x="620" y="${500 + index * 52}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="50" font-weight="bold" fill="${cardInk(color)}">${xml(line)}</text>`).join('')}
      ${purchase.map((line, index) => `<text x="620" y="${647 + index * 27}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="25" fill="${cardInk(color)}">${xml(line)}</text>`).join('')}
      <rect x="290" y="770" width="660" height="660" rx="36" fill="#ffffff" stroke="#e7e1f1" stroke-width="6"/>
      <text x="620" y="1520" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="52" font-weight="bold" fill="#211b35">Scannez pour vous inscrire</text>
      <text x="620" y="1590" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#6c657d">${shop.welcome_stamps > 0 ? xml(shop.welcome_stamps + ' tampon' + (shop.welcome_stamps > 1 ? 's offerts' : ' offert') + ' à l’inscription · ') : ''}Carte dans votre téléphone</text>
      <text x="620" y="1680" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" fill="#9a90ab">${xml(url.replace(/^https?:\/\//, ''))}</text>
    </svg>`
    return sharp(Buffer.from(svg)).composite([
      { input: logo, top: 93, left: 520 },
      { input: qr, top: 790, left: 310 },
    ]).withMetadata({ density: 212 }).png().toBuffer()
  }, { 'Content-Disposition': 'inline; filename="affiche-' + shop.slug + '.png"' })
}
// Le logo public est une adresse versionnée : on relit la référence stockée (R2 ou image intégrée).
async function rawLogo(shop: string) {
  const data = await row<{ logo: string | null }>('select logo from fidelia.shops where id=$1', [shop])
  return data?.logo ?? null
}
