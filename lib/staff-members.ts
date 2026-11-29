import 'server-only'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { cardSql, movementSql, row, rows, rpc, rpcValue } from './db'
import { mailEnabled } from './mailer'
import { sendWelcome } from './members'
import { publicShop } from './public'
import { ok, fail } from './staff-response'
import type { Card } from './model'

const uuid = z.string().uuid()
const email = z.email().max(254).transform(value => value.toLowerCase())
export const loadCard = async (shop: string, id: string, manager: boolean) => ok({
  card: await row<Card>(cardSql('c.shop_id=$1 and c.id=$2'), [shop, id]) ?? null,
  history: await rows(movementSql('m.shop_id=$1 and m.card_id=$2', manager) + ' order by m.version desc limit 50', [shop, id]),
})

export async function staffMemberAction(body: Record<string, unknown> & { action: string }, shopId: string, staff: { actor: string; manager: boolean; slug: string }) {
  if ((body.action === 'member-save' || body.action === 'member-delete') && !staff.manager) return fail('Accès refusé', 403)
  if (body.action === 'members') {
    // Liste paginée (50 par page) avec recherche et filtres ; le total est toujours affiché.
    const query = z.string().trim().max(120).default('').parse(body.query).replace(/^(?:rudia|fidelia):/i, '')
    const filter = z.enum(['all', 'reward', 'near', 'unverified', 'outsideWallet']).default('all').parse(body.filter)
    const offset = z.coerce.number().int().min(0).max(100000).default(0).parse(body.offset)
    const where = ['c.shop_id=$1']
    const params: unknown[] = [shopId]
    if (query) { params.push('%' + query.toLowerCase().replace(/[%_\\]/g, '\\$&') + '%', query.toUpperCase()); where.push(`(lower(c.first_name||' '||c.last_name) like $2 or lower(c.email) like $2 or c.code=$3)`) }
    if (filter === 'reward') where.push('c.reward_id is not null')
    if (filter === 'near') where.push('c.reward_id is null and c.count=p.threshold-1')
    if (filter === 'outsideWallet') where.push('c.wallet_added_at is null')
    if (filter === 'unverified') where.push('c.email_verified_at is null')
    const [cards, total] = await Promise.all([
      rows<Card>(cardSql(where.join(' and ')) + ' order by c.created_at desc,c.id limit 50 offset $' + (params.length + 1), [...params, offset]),
      row<{ n: number }>('select count(*) as n from fidelia.cards c join fidelia.programs p on p.shop_id=c.shop_id and p.id=c.program_id where c.archived_at is null and ' + where.join(' and '), params),
    ])
    return ok({ cards, total: total?.n ?? 0 })
  }
  if (body.action === 'member-create') {
    // Carte créée au comptoir par le vendeur (client pressé ou sans smartphone).
    const input = z.object({ first: z.string().trim().min(1).max(70), last: z.string().trim().max(70).default(''), email: z.union([z.literal(''), email]).default(''),
      phone: z.union([z.literal(''), z.string().transform(value => value.replace(/[\s().-]/g, '')).pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/))]).default('') }).parse(body)
    const shopRow = await row<{ slug: string }>('select slug from fidelia.shops where id=$1', [shopId])
    const shop = shopRow ? await publicShop(shopRow.slug) : null
    if (!shop) return fail('Accès refusé', 403)
    const address = input.email || randomUUID() + '@sans-email.invalid'
    const id = await rpcValue<string>('fidelia_enroll', { p_shop: shopId, p_email: address, p_enrollment: { first: input.first, last: input.last, phone: input.phone, email: false, sms: false } })
    if (!id) return fail('Vérifiez : une carte existe déjà avec cette adresse e-mail. Recherchez-la dans Clients.', 409)
    if (input.email) await sendWelcome(shop, input.email, input.first).catch(error => console.error(error))
    return loadCard(shopId, id, staff.manager)
  }
  if (body.action === 'member-save') {
    const input = z.object({ card: uuid, first: z.string().trim().min(1).max(70), last: z.string().trim().max(70), email: z.union([z.literal(''), email]),
      phone: z.union([z.literal(''), z.string().transform(value => value.replace(/[\s().-]/g, '')).pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/))]) }).parse(body)
    const existing = await row<{ email: string }>('select email from fidelia.cards where id=$1 and shop_id=$2 and archived_at is null', [input.card, shopId])
    if (!existing) return fail('Carte introuvable', 404)
    const nextEmail = input.email || (existing.email.endsWith('@sans-email.invalid') ? existing.email : randomUUID() + '@sans-email.invalid')
    await rpc('fidelia_staff_member', { p_actor: staff.actor, p_shop: shopId, p_card: input.card, p_first: input.first, p_last: input.last, p_phone: input.phone, p_email: nextEmail })
    if (input.email && input.email !== existing.email && mailEnabled()) {
      const shop = await publicShop(staff.slug)
      if (shop) await sendWelcome(shop, input.email, input.first).catch(error => console.error(error))
    }
    return loadCard(shopId, input.card, staff.manager)
  }
  if (body.action === 'member-delete') {
    // Demande RGPD transmise au commerce : la carte est anonymisée, son historique chiffré reste pour les statistiques.
    const card = uuid.parse(body.card)
    if (!(await row('select 1 from fidelia.cards where id=$1 and shop_id=$2 and archived_at is null', [card, shopId]))) return fail('Carte introuvable', 404)
    await rpc('fidelia_privacy', { p_card: card, p_first: null, p_last: null, p_phone: null, p_delete: true })
    return ok({ done: true })
  }
}
