import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { rows, rpcValue } from '@/lib/db'
import { cardAuth, legacyMemberCookie, memberCookie, walletCard } from '@/lib/public'

import { mailEnabled } from '@/lib/mailer'
import { sendEmailChange } from '@/lib/members'

const idSchema = z.string().uuid()
export async function GET(request: NextRequest) {
  const id = idSchema.safeParse(request.nextUrl.searchParams.get('id'))
  if (!id.success || !(await cardAuth(id.data))) return new Response(null, { status: 401 })
  const card = await walletCard(id.data)
  if (!card || card.archived_at) return new Response(null, { status: 404 })
  const [moves, consent] = await Promise.all([
    rows('select kind,before_count,after_count,occurred_at,spend_cents from fidelia.movements where card_id=$1 and shop_id=$2 order by version', [card.id, card.shop_id]),
    rows('select channel,allowed,wording,at from fidelia.consent_log where card_id=$1 and shop_id=$2 order by at', [card.id, card.shop_id]),
  ])
  return Response.json({ commerce: card.shop.name, prenom: card.first_name, nom: card.last_name, email: card.email, telephone: card.phone, anniversaire: card.birth_month ? card.birth_day + '/' + card.birth_month : null, achats: card.count, creation: card.created_at, passages: moves, accords: consent }, { headers: { 'Content-Disposition': 'attachment; filename="mon-export-rudia.json"', 'Cache-Control': 'private, no-store' } })
}
export async function POST(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
  const form = await request.formData().catch(() => null)
  const id = idSchema.safeParse(form?.get('id'))
  if (!id.success || !(await cardAuth(id.data))) return new Response(null, { status: 401 })
  const deleting = form?.get('action') === 'delete' && form.get('confirm') === 'oui'
  const redirect = (status: string) => NextResponse.redirect(new URL('/carte/' + id.data + '/donnees?etat=' + status, request.url), 303)
  if (form?.get('action') === 'email') {
    const email = z.email().max(254).safeParse(String(form.get('email') ?? '').trim().toLowerCase())
    if (!email.success || !mailEnabled()) return redirect('erreur')
    const card = await walletCard(id.data)
    if (!card || card.archived_at || card.shop.suspended || card.email === email.data) return redirect('erreur')
    const allowed = await rpcValue<boolean>('fidelia_rate', { p_key: 'change-email:' + id.data, p_limit: 3, p_seconds: 3600 })
    if (!allowed) return redirect('limite')
    try {
      const sent = await sendEmailChange(card.shop, card.id, card.email, email.data)
      return redirect(sent ? 'email' : 'limite')
    } catch (error) {
      console.error(error)
      return redirect('erreur')
    }
  }
  const input = z.object({
    first: z.string().trim().min(1).max(70), last: z.string().trim().max(70),
    phone: z.union([z.literal(''), z.string().transform(value => value.replace(/[\s().-]/g, '')).pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/))]),
  }).safeParse({ first: form?.get('first'), last: form?.get('last') ?? '', phone: form?.get('phone') ?? '' })
  if (!deleting && (form?.get('action') !== 'update' || !input.success)) return redirect('erreur')
  const done = await rpcValue<boolean>('fidelia_privacy', { p_card: id.data, p_first: input.data?.first ?? null, p_last: input.data?.last ?? null, p_phone: input.data?.phone ?? null, p_delete: deleting }).catch(() => false)
  if (!done) return redirect('erreur')
  if (!deleting) return redirect('ok')
  const response = NextResponse.redirect(new URL('/carte/supprimee', request.url), 303)
  response.cookies.delete(memberCookie(id.data))
  response.cookies.delete(legacyMemberCookie(id.data))
  return response
}
