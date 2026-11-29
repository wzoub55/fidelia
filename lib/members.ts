import 'server-only'
import { randomBytes } from 'node:crypto'
import { origin, row, rpcValue } from './db'
import { emails } from './emails'
import { sendEmail, type MailOptions } from './mailer'
import type { Shop } from './model'
import { hash, rule, type PublicShop } from './public'

/** Les e-mails aux clients portent le nom du commerce, et les réponses arrivent chez lui. */
export async function shopMailOptions(shop: string): Promise<MailOptions> {
  const data = await row<{ name: string; reply: string | null }>(`select s.name,coalesce(s.contact_email,(select st.email from fidelia.staff st where st.shop_id=s.id and st.role='manager' order by st.created_at limit 1)) as reply
    from fidelia.shops s where s.id=$1`, [shop])
  return { fromName: data?.name, replyTo: data?.reply }
}
/** Lien e-mail à usage unique (20 min) : vérifie l’adresse et ouvre la carte sur n’importe quel appareil. */
export async function memberLink(shop: string, email: string, enrollment: Record<string, unknown> | null = null) {
  const token = randomBytes(32).toString('base64url')
  const sent = await rpcValue<boolean>('fidelia_member_request', { p_shop: shop, p_email: email, p_hash: hash(token), p_enrollment: enrollment })
  return sent ? { link: origin() + '/carte/verification?token=' + token, key: 'member-' + hash(token) } : null
}
const brandOf = (shop: Shop) => ({ id: shop.id, name: shop.name, color: shop.color })
export async function sendWelcome(shop: PublicShop, email: string, first: string) {
  const link = await memberLink(shop.id, email)
  if (!link) throw new Error("Confirmation indisponible")
  await sendEmail(email, emails.welcome(brandOf(shop), first, rule(shop.program), link.link, shop.welcome_stamps), link.key, await shopMailOptions(shop.id))
}
export async function sendRecovery(shop: PublicShop, email: string) {
  const link = await memberLink(shop.id, email)
  if (link) await sendEmail(email, emails.recovery(brandOf(shop), link.link), link.key, await shopMailOptions(shop.id))
}
/** Changement d’adresse : le lien part vers la nouvelle adresse et ne modifie la carte qu’à l’ouverture. */
export async function sendEmailChange(shop: Shop, card: string, previousEmail: string, email: string) {
  const link = await memberLink(shop.id, email, { change_card: card, previous_email: previousEmail })
  if (link) await sendEmail(email, emails.emailChange(brandOf(shop), link.link), link.key, await shopMailOptions(shop.id))
  return Boolean(link)
}
