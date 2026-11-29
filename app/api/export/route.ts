import { NextRequest } from 'next/server'
import { z } from 'zod'
import { configured, row, rows } from '@/lib/db'
import { currentUser } from '@/lib/auth'

// Export CSV (gérant) : clients ou journal des passages. Séparateur « ; » et BOM pour Excel en français.
const cell = (value: unknown) => {
  const text = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value)
  // Neutralise les formules (injection CSV) et échappe les guillemets.
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text
  return /[;"\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe
}
const csv = (head: string[], data: unknown[][]) => '﻿' + [head, ...data].map(line => line.map(cell).join(';')).join('\r\n')
export async function GET(request: NextRequest) {
  if (!configured()) return new Response(null, { status: 503 })
  const user = await currentUser()
  if (!user) return new Response(null, { status: 401 })
  const params = z.object({ shop: z.string().uuid(), type: z.enum(['clients', 'journal']) }).safeParse(Object.fromEntries(request.nextUrl.searchParams))
  if (!params.success) return new Response(null, { status: 400 })
  const { shop, type } = params.data
  const staff = await row<{ name: string }>("select s.name from fidelia.staff st join fidelia.shops s on s.id=st.shop_id where st.shop_id=$1 and st.user_id=$2 and st.role='manager' and not s.suspended", [shop, user.id])
  if (!staff) return new Response(null, { status: 403 })
  let body: string
  if (type === 'clients') {
    const list = await rows<Record<string, unknown>>(`select c.first_name,c.last_name,case when c.email like '%@sans-email.invalid' then '' else c.email end as email,c.phone,c.code,c.count,p.threshold,
        (c.reward_id is not null) as reward,c.created_at,c.email_verified_at is not null as verified,c.wallet_added_at is not null as wallet,
        coalesce((select allowed from fidelia.consent x where x.card_id=c.id and x.channel='email'),false) as offers_email,
        (select max(m.occurred_at) from fidelia.movements m where m.card_id=c.id and m.kind='purchase') as last_visit
      from fidelia.cards c join fidelia.programs p on p.id=c.program_id where c.shop_id=$1 and c.archived_at is null order by c.created_at`, [shop])
    body = csv(['Prénom', 'Nom', 'E-mail', 'Téléphone', 'Code', 'Tampons', 'Seuil', 'Cadeau disponible', 'Inscription', 'E-mail confirmé', 'Dans un Wallet', 'Accord offres e-mail', 'Dernière visite'],
      list.map(item => [item.first_name, item.last_name, item.email, item.phone, item.code, item.count, item.threshold, item.reward ? 'oui' : 'non', item.created_at, item.verified ? 'oui' : 'non', item.wallet ? 'oui' : 'non', item.offers_email ? 'oui' : 'non', item.last_visit]))
  } else {
    const list = await rows<Record<string, unknown>>(`select m.occurred_at,c.first_name,c.last_name,c.code,m.kind,m.before_count,m.after_count,m.spend_cents,m.reason,m.actor_label
      from fidelia.movements m join fidelia.cards c on c.id=m.card_id where m.shop_id=$1 order by m.occurred_at desc,m.id`, [shop])
    const kinds: Record<string, string> = { purchase: 'Passage', reward: 'Cadeau remis', paper: 'Reprise papier', reversal: 'Correction', bonus: 'Bonus', expiry: 'Expiration' }
    body = csv(['Date', 'Prénom', 'Nom', 'Code', 'Type', 'Avant', 'Après', 'Montant (€)', 'Motif', 'Par'],
      list.map(item => [item.occurred_at, item.first_name, item.last_name, item.code, kinds[String(item.kind)] ?? item.kind, item.before_count, item.after_count, item.spend_cents === null ? '' : (Number(item.spend_cents) / 100).toFixed(2).replace('.', ','), item.reason, item.actor_label]))
  }
  const file = staff.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-' + type + '-' + new Date().toISOString().slice(0, 10) + '.csv'
  return new Response(body, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + file + '"', 'Cache-Control': 'private, no-store' } })
}
