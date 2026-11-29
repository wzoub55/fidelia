import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { inTransaction, rpcValue } from '@/lib/db'
import { enrollmentFull, hash, memberCookie, memberCookieOptions, publicShop, signMember } from '@/lib/public'
import { sendRecovery, sendWelcome } from '@/lib/members'

const optional = (value: FormDataEntryValue | null) => typeof value === 'string' ? value.trim() : ''
export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null)
  const slug = z.string().regex(/^[a-z0-9-]{2,80}$/).safeParse(form?.get('slug'))
  if (!slug.success || !form || request.headers.get('sec-fetch-site') === 'cross-site') return new NextResponse('Requête invalide', { status: 400 })
  const redirect = (path: string) => request.headers.get('accept') === 'application/json'
    ? NextResponse.json({ location: path }, { headers: { 'Cache-Control': 'no-store' } })
    : NextResponse.redirect(new URL(path, request.url), 303)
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
  if (optional(form.get('website'))) return redirect('/carte/e-mail')
  if (!(elapsed > 1500)) return redirect(back + 'error=busy')
  try {
    const shop = await publicShop(slug.data)
    if (!shop) return new NextResponse('Établissement introuvable', { status: 404 })
    if (!process.env.MEMBER_SIGNING_SECRET) return redirect(back + 'error=service')
    // Plafond partagé : 10 demandes par adresse IP et par quart d’heure.
    if (!(await rpcValue<boolean>('fidelia_rate', { p_key: 'enroll:' + ip, p_limit: 10, p_seconds: 900 }))) return redirect(back + 'error=busy')
    const recipient = hash(address.data)
    if (!(await rpcValue<boolean>('fidelia_rate', { p_key: 'enroll-recipient:' + recipient, p_limit: 5, p_seconds: 3600 }))) return redirect(back + 'error=busy')
    if (enrollment?.data) {
      if (await enrollmentFull(shop.id)) return redirect(back + 'error=full')
      // Carte immédiate : le client l’ajoute à son Wallet devant le comptoir. L’e-mail confirme l’adresse ensuite.
      const source = optional(form.get('voisin'))
      const id = await inTransaction(async client => {
        const created = await rpcValue<string>('fidelia_enroll', { p_shop: shop.id, p_email: address.data, p_enrollment: enrollment.data }, client)
        if (created && /^[a-z0-9-]{2,80}$/.test(source)) {
          await client.query(`update fidelia.cards c set source_shop=s.id from fidelia.shops s
            where c.id=$1 and c.shop_id=$2 and s.slug=$3 and not s.suspended and exists (
              select 1 from fidelia.partnerships p where p.accepted_at is not null
              and ((p.requester=c.shop_id and p.target=s.id) or (p.target=c.shop_id and p.requester=s.id)))`, [created, shop.id, source])
        }
        return created
      })
      if (id) {
        const mailed = await sendWelcome(shop, address.data, enrollment.data.first).then(() => true).catch(() => false)
        const response = redirect('/carte/' + id + '?bienvenue=1' + (mailed ? '' : '&courriel=indisponible'))
        response.cookies.set(memberCookie(id), await signMember(id, 'card', '180d'), memberCookieOptions(request))
        return response
      }
    }
    // Adresse déjà inscrite ou récupération : on n’indique jamais si une carte existe.
    await sendRecovery(shop, address.data).catch(() => console.error('rudia.recovery_mail_failed'))
    return redirect('/carte/e-mail?commerce=' + encodeURIComponent(shop.slug))
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Inscriptions temporairement')) return redirect(back + 'error=busy')
    if (error instanceof Error && /^(Limite de 50 cartes actives|Abonnement requis)/.test(error.message)) return redirect(back + 'error=full')
    return redirect(back + 'error=service')
  }
}
