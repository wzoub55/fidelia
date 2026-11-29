import 'server-only'
import { row, rows } from './db'
import { mailEnabled } from './mailer'
import { smsEnabled } from './campaigns'
import { assistantEnabled } from './assistant'
import { walletAvailability } from './wallet'
import { storageEnabled } from './storage'
import { supportEmail } from './support'

/** Fonctions réellement disponibles : l’interface masque tout ce qui n’est pas configuré. */
export async function features() {
  const launch = await row<{ value: boolean }>("select value='true'::jsonb as value from fidelia.settings where key='launch_free'")
  const wallet = walletAvailability()
  return {
    email: mailEnabled(), sms: smsEnabled() && !launch?.value, ai: assistantEnabled(), apple: wallet.apple, google: wallet.google,
    googleWalletPublic: wallet.google && process.env.GOOGLE_WALLET_PUBLISHED === 'true',
    stripe: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID), storage: storageEnabled(),
    launchFree: launch?.value ?? false, support: supportEmail(),
  }
}
export type Features = Awaited<ReturnType<typeof features>>

/** Notification interne visible par l’équipe (cloche). */
export async function addNotice(shop: string, kind: string, title: string, body = '', link: string | null = null) {
  await rows('insert into fidelia.notices(shop_id,kind,title,body,link) values($1,$2,$3,$4,$5)', [shop, kind, title.slice(0, 160), body.slice(0, 500), link])
}
export async function notices(shop: string, user: string) {
  const [list, read] = await Promise.all([
    rows<{ id: number; kind: string; title: string; body: string; link: string | null; created_at: string }>('select id,kind,title,body,link,created_at from fidelia.notices where shop_id=$1 order by created_at desc limit 30', [shop]),
    row<{ read_at: string }>('select read_at from fidelia.notice_reads where user_id=$1 and shop_id=$2', [user, shop]),
  ])
  const since = read ? new Date(read.read_at).getTime() : 0
  return { notices: list, unread: list.filter(item => new Date(item.created_at).getTime() > since).length }
}
export const markNoticesRead = (shop: string, user: string, ids: number[]) =>
  rows(`insert into fidelia.notice_reads(user_id,shop_id,read_at)
    select $1,$2,max(created_at) from fidelia.notices where shop_id=$2 and id=any($3::bigint[]) having count(*)>0
    on conflict(user_id,shop_id) do update set read_at=greatest(fidelia.notice_reads.read_at,excluded.read_at)`, [user, shop, ids])
