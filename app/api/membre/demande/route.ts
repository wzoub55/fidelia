import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { origin, rpcValue } from '@/lib/db'
import { hash, publicShop } from '@/lib/public'
import { sendEmail } from '@/lib/mailer'

const optional = (value: FormDataEntryValue | null) => typeof value === 'string' ? value.trim() : ''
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
  try {
    const shop = await publicShop(slug.data)
    if (!shop) return new NextResponse('Établissement introuvable', { status: 404 })
    const mail = Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM)
    if (!process.env.MEMBER_SIGNING_SECRET || (!mail && process.env.NODE_ENV === 'production')) return redirect(back + 'error=service')
    const token = randomBytes(32).toString('base64url')
    const sent = await rpcValue<boolean>('fidelia_member_request', { p_shop: shop.id, p_email: address.data, p_hash: hash(token), p_enrollment: enrollment?.data ?? null })
    if (sent) {
      const link = origin() + '/carte/verification?token=' + token
      if (!mail) console.info('[Fidélia] Lien de carte pour ' + address.data + ' : ' + link)
      else try {
        await sendEmail(address.data, 'Votre carte · ' + shop.name, 'Ouvrez ce lien dans les 20 minutes pour accéder à votre carte.\n\n' + link, 'member-' + hash(token))
      } catch { /* Do not reveal whether this email already owns a card. */ }
    }
    return redirect('/carte/e-mail')
  } catch { return redirect(back + 'error=service') }
}
