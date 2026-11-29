import 'server-only'
import { createHash } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { configured, row, rows } from './db'
import type { Card, Program, Shop } from './model'
import { progressLabel } from './card-rules'

export type PublicShop = Shop & { program: Program; birthday_active: boolean }
export type Partner = { name: string; slug: string; offer: string | null }
export type WalletCard = Card & {
  archived_at: string | null; shop_id: string; scan_token: string; apple_token: string; wallet_tag: number; updated_at: string
  wallet_message: string | null; wallet_message_at: string | null; wallet_added_at: string | null; email_verified_at: string | null; shop: Shop; partners: Partner[]
}
const shopFields = 's.id,s.name,s.slug,s.color,s.timezone,s.booking_url,s.suspended,s.welcome_stamps,s.referral_stamps,s.birthday_stamps,s.happy_hours,s.review_url,s.latitude,s.longitude,s.partner_offer,s.category,s.is_demo,s.automation_hour,s.address,s.phone,s.hours,s.website,s.instagram,s.contact_email,s.min_interval_minutes,s.stamps_validity_months,s.reward_validity_days,s.track_purchase_amounts'
/** Le logo (base64, jusqu’à 100 Ko) n’est pas recopié dans les réponses : on renvoie son adresse versionnée. */
export const shopColumns = shopFields + ",case when s.logo is null then null else '/api/wallet/image/'||s.id||'/logo?v='||left(md5(s.logo),10) end as logo"
const walletShopColumns = shopFields + ',s.logo'
export const memberCookieOptions = (request: { nextUrl: { hostname: string } }) => ({ httpOnly: true, sameSite: 'lax' as const, secure: !['localhost', '127.0.0.1'].includes(request.nextUrl.hostname), path: '/', maxAge: 180 * 86400 })
export async function enrollmentFull(shop: string) {
  const result = await row<{ full: boolean }>('select exists(select 1 from fidelia.cards where shop_id=$1 and archived_at is null offset 49) as full', [shop])
  return result?.full === true
}
export async function publicShop(slug: string) {
  if (!configured() || !/^[a-z0-9-]{2,80}$/.test(slug)) return null
  return await row<PublicShop>('select ' + shopColumns + ",(not s.is_demo and exists(select 1 from fidelia.automations a where a.shop_id=s.id and a.kind='birthday' and a.enabled) and fidelia_private.billing_allows(s.id,'campaign')) as birthday_active,to_jsonb(p) as program from fidelia.shops s join fidelia.programs p on p.shop_id=s.id and p.id=s.current_program where s.slug=$1 and not s.suspended", [slug]) ?? null
}
/** Partenaires du quartier ayant accepté le partenariat, avec leur offre aux membres. */
export async function partners(shop: string) {
  return rows<Partner>(`select s.name,s.slug,s.partner_offer as offer from fidelia.partnerships x
    join fidelia.shops s on s.id=case when x.requester=$1 then x.target else x.requester end
    where (x.requester=$1 or x.target=$1) and x.accepted_at is not null and not s.suspended order by s.name`, [shop])
}
export function hash(token: string) { return createHash('sha256').update(token).digest('hex') }
function key() {
  if (!process.env.MEMBER_SIGNING_SECRET || process.env.MEMBER_SIGNING_SECRET.length < 32) throw new Error('MEMBER_SIGNING_SECRET manquant')
  return new TextEncoder().encode(process.env.MEMBER_SIGNING_SECRET)
}
export async function signMember(id: string, scope: string, validity = '1h') {
  return new SignJWT({ scope }).setProtectedHeader({ alg: 'HS256' }).setSubject(id).setIssuedAt().setExpirationTime(validity).sign(key())
}
export async function verifyMember(token: string, scope: string) {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    return payload.scope === scope && typeof payload.sub === 'string' ? payload.sub : null
  } catch { return null }
}
export const memberCookie = (id: string) => 'rudia-card-' + id
export const legacyMemberCookie = (id: string) => 'fidelia-card-' + id
export async function cardAuth(id: string) {
  const store = await cookies()
  const token = (store.get(memberCookie(id)) ?? store.get(legacyMemberCookie(id)))?.value
  return Boolean(token && await verifyMember(token, 'card') === id)
}
export async function walletCard(id: string) {
  if (!configured() || !/^[0-9a-f-]{36}$/i.test(id)) return null
  const card = await row<WalletCard>(`select c.id,c.first_name,c.last_name,c.email,c.phone,c.code,c.count,c.version,c.paper_used,c.created_at,
      c.birth_month,c.birth_day,c.referral_code,c.shop_id,c.scan_token,c.apple_token,c.wallet_tag,c.updated_at,c.archived_at,c.wallet_message,c.wallet_message_at,c.wallet_added_at,c.email_verified_at,
      to_jsonb(p) as program,(select to_jsonb(x) from (select ${walletShopColumns} from fidelia.shops s where s.id=c.shop_id) x) as shop
    from fidelia.cards c join fidelia.programs p on p.shop_id=c.shop_id and p.id=c.program_id where c.id=$1`, [id])
  if (!card) return null
  card.partners = await partners(card.shop_id)
  return card
}
export const rule = (p: Program) => 'Après ' + p.threshold + ' achat' + (p.threshold > 1 ? 's payés' : ' payé') + ', ' + p.reward.charAt(0).toLowerCase() + p.reward.slice(1) + '.'
export const progressText = (c: Pick<Card, 'count' | 'program'>) => progressLabel(c.count, c.program.threshold)
