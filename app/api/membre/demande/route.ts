import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { origin, rpcValue } from '@/lib/db'
import { hash, memberCookie, memberCookieOptions, publicShop, rule, signMember } from '@/lib/public'
import { sendEmail } from '@/lib/mailer'
import { emails } from '@/lib/emails'

const optional = (value: FormDataEntryValue | null) => typeof value === 'string' ? value.trim() : ''
// Plafond en mémoire : 10 demandes par adresse IP et par quart d’heure (par instance du serveur).
const recent = new Map<string, number[]>()
function limited(ip: string) {
  const now = Date.now()
  const list = (recent.get(ip) ?? []).filter(at => now - at < 900000)
  list.push(now); recent.set(ip, list)
  if (recent.size > 5000) recent.clear()
  return list.length > 10
}
/** Lien e-mail à usage unique (20 min) : il vérifie l’adresse et ouvre la carte sur n’importe quel appareil. */
async function memberLink(shop: string, email: string) {
  const token = randomBytes(32).toString('base64url')
  const sent = await rpcValue<boolean>('fidelia_member_request', { p_shop: shop, p_email: email, p_hash: hash(token), p_enrollment: null })
  return sent ? { link: origin() + '/carte/verification?token=' + token, key: 'member-' + hash(token) } : null
}
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null)
  const slug = z.string().regex(/^[a-z0-9-]{2,80}$/).safeParse(form?.get('slug'))
  if (!slug.success || !form || request.headers.get('sec-fetch-site') === 'cross-site') return new NextResponse('Requête invalide', { status: 400 })
  const redirect = (path: string) => NextResponse.redirect(new URL(path, request.url), 303)
  const recover = form.get('mode') === 'recover'
  const ref = optional(form.get('ref'))
  const back = '/inscription/' + slug.data + '?' + (recover ? 'mode=recuperer&' : '') + (/^[a-z0-9]{8}$/.test(ref) ? 'parrain=' + ref + '&' : '')
  const address = z.email().max(254).safeParse(String(form.get('email')).toLowerCase().trim())
  // Inscription en 15 secondes : seuls le prénom et l’e-mail sont obligatoires. Le téléphone l’est pour accepter les SMS.
  const enrollment = recover ? undefined : z.object({
    first: z.string().min(1).max(70), last: z.string().max(70),
    phone: z.union([z.literal(''), z.string().transform(value => value.replace(/[\s().-]/g, '')).pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/))]),
    email: z.boolean(), sms: z.boolean(),
    month: z.union([z.literal(''), z.coerce.number().int().min(1).max(12)]), day: z.union([z.literal(''), z.coerce.number().int().min(1).max(31)]),
    ref: z.union([z.literal(''), z.string().regex(/^[a-z0-9]{8}$/)]),
  }).refine(value => !value.sms || value.phone !== '').refine(value => (value.month === '') === (value.day === ''))
    .safeParse({ first: optional(form.get('first')), last: optional(form.get('last')), phone: optional(form.get('phone')), email: form.has('offersEmail'), sms: form.has('offersSms'), month: optional(form.get('month')), day: optional(form.get('day')), ref })
  if (!address.success || enrollment?.success === false) return redirect(back + 'error=fields')
  // Anti-robots : champ piège invisible, délai minimal de saisie et plafond par adresse IP.
  const elapsed = Date.now() - Number(form.get('t'))
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local'
  if (optional(form.get('website')) || !(elapsed > 1500) || limited(ip)) return redirect('/carte/e-mail')
  try {
    const shop = await publicShop(slug.data)
    if (!shop) return new NextResponse('Établissement introuvable', { status: 404 })
    if (!process.env.MEMBER_SIGNING_SECRET) return redirect(back + 'error=service')
    const brand = { id: shop.id, name: shop.name, color: shop.color }
    if (enrollment?.data) {
      // Carte immédiate : le client l’ajoute à son Wallet devant le comptoir. L’e-mail confirme l’adresse ensuite.
      const id = await rpcValue<string>('fidelia_enroll', { p_shop: shop.id, p_email: address.data, p_enrollment: enrollment.data })
      if (id) {
        const link = await memberLink(shop.id, address.data)
        if (link) await sendEmail(address.data, emails.welcome(brand, enrollment.data.first, rule(shop.program), link.link, shop.welcome_stamps), link.key).catch(error => console.error(error))
        const response = redirect('/carte/' + id + '?bienvenue=1')
        response.cookies.set(memberCookie(id), await signMember(id, 'card', '180d'), memberCookieOptions(request))
        return response
      }
    }
    // Adresse déjà inscrite ou récupération : on n’indique jamais si une carte existe.
    const link = await memberLink(shop.id, address.data)
    if (link) await sendEmail(address.data, emails.recovery(brand, link.link), link.key).catch(error => console.error(error))
    return redirect('/carte/e-mail')
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Inscriptions temporairement')) return redirect(back + 'error=busy')
    return redirect(back + 'error=service')
  }
}
