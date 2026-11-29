import { z } from 'zod'
import { configured, row, rpcValue } from '@/lib/db'
import { hash } from '@/lib/public'
import { shopPlan } from '@/lib/billing'

// API pour caisse connectée (SumUp, Zettle, Square, logiciel de caisse) :
// POST /api/caisse/v1/passages  Authorization: Bearer rud_…
// { "card": "CODE ou contenu du QR", "amount_cents": 1250, "kind": "purchase" | "reward", "idempotency_key": "uuid" }
const input = z.object({
  card: z.string().trim().min(4).max(120).transform(value => value.replace(/^(?:rudia|fidelia):/i, '')),
  amount_cents: z.number().int().min(0).max(10000000).optional(),
  kind: z.enum(['purchase', 'reward']).default('purchase'),
  idempotency_key: z.string().uuid(),
})
const reply = (data: object, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
export async function POST(request: Request) {
  if (!configured()) return reply({ error: 'Service indisponible' }, 503)
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!/^(?:rud|fid)_[\w-]{32}$/.test(token)) return reply({ error: 'Clé d’API invalide' }, 401)
  const shop = await row<{ id: string }>('select id from fidelia.shops where api_key_hash=$1 and not suspended', [hash(token)])
  if (!shop) return reply({ error: 'Clé d’API invalide' }, 401)
  if (!(await shopPlan(shop.id)).pro) return reply({ error: 'Formule Pro requise' }, 402)
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return reply({ error: 'Requête invalide', details: parsed.error.issues.map(issue => issue.path.join('.') + ' : ' + issue.message) }, 400)
  try {
    const allowed = await rpcValue<boolean>('fidelia_rate', { p_key: 'pos:' + shop.id, p_limit: 240, p_seconds: 60 })
    if (!allowed) return Response.json({ error: 'Trop de requêtes' }, { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': '60' } })
    const result = await rpcValue('fidelia_pos', { p_shop: shop.id, p_lookup: parsed.data.card, p_key: parsed.data.idempotency_key, p_spend: parsed.data.amount_cents, p_kind: parsed.data.kind })
    return reply({ ok: true, ...result as object })
  } catch (error) {
    const text = error instanceof Error ? error.message : ''
    const known = ['Carte introuvable', 'Un cadeau est déjà disponible', 'Aucun cadeau disponible', 'Abonnement requis', 'Cette confirmation', 'Passage déjà validé']
    if (known.some(prefix => text.startsWith(prefix))) return reply({ error: text }, text.startsWith('Carte') ? 404 : 409)
    return reply({ error: 'Erreur serveur' }, 500)
  }
}
