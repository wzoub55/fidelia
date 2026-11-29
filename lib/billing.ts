import 'server-only'
import Stripe from 'stripe'
import type { PoolClient } from 'pg'
import { inTransaction, origin, row, rpc, rpcValue } from './db'
import type { Plan } from './model'

export function stripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('Paiement indisponible. Stripe doit être configuré.')
  return new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 1, timeout: 10000 })
}
export function smsPack() {
  const credits = Number(process.env.SMS_PACK_CREDITS)
  const price = process.env.STRIPE_SMS_PRICE_ID
  return price && Number.isInteger(credits) && credits > 0 ? { credits, price } : null
}
const prices = () => ({ essentiel: process.env.STRIPE_PRICE_ID, pro: process.env.STRIPE_PRO_PRICE_ID })
export async function subscriptionPrices(): Promise<Record<string, string>> {
  if (!process.env.STRIPE_SECRET_KEY) return {}
  const stripe = stripeClient()
  const result: Record<string, string> = {}
  await Promise.all(Object.entries(prices()).map(async ([plan, id]) => {
    if (!id) return
    const price = await stripe.prices.retrieve(id).catch(() => null)
    if (!price || !price.active || !price.recurring || price.unit_amount === null) return
    const format = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: price.currency })
    const decimals = format.resolvedOptions().maximumFractionDigits ?? 2
    const amount = format.format(price.unit_amount / 10 ** decimals)
    const periods: Record<string, string> = { day: 'jour', week: 'semaine', month: 'mois', year: 'an' }
    result[plan] = amount + (price.tax_behavior === 'exclusive' ? ' HT' : '') + ' / ' + price.recurring.interval_count + ' ' + (periods[price.recurring.interval] ?? price.recurring.interval)
  }))
  return result
}
/** La formule Pro n’est exigée que lorsqu’un tarif Pro est configuré. */
export const proRequired = () => Boolean(process.env.STRIPE_PRO_PRICE_ID)

const paidSubscription = "b.paid_until > now() and b.status not in ('unpaid','incomplete','incomplete_expired','paused')"

export async function shopPlan(shop: string): Promise<Plan> {
  const data = await row<{ is_demo: boolean; free_members: number; launch_free: boolean; plan: Plan['name'] | null }>(
    `select s.is_demo,s.free_members,fidelia_private.launch_free() as launch_free,
      case when ${paidSubscription} then b.plan end as plan
      from fidelia.shops s left join fidelia.billing b on b.shop_id=s.id where s.id=$1`, [shop])
  const name = data?.plan ?? 'gratuit'
  return { name, pro: Boolean(data?.is_demo || data?.launch_free) || !proRequired() || name === 'pro', freeMembers: data?.free_members ?? 50 }
}

export async function canCreateShop(user: string, email: string, client?: PoolClient) {
  const result = await row<{ allowed: boolean }>(`
    select (
      not exists (select 1 from fidelia.staff where user_id=$1)
      and not exists (select 1 from fidelia.invites where email=$2 and expires_at>now())
    ) or (
      not fidelia_private.launch_free() and exists (
        select 1 from fidelia.staff st
        join fidelia.shops s on s.id=st.shop_id
        join fidelia.billing b on b.shop_id=s.id
        where st.user_id=$1 and st.role='manager' and not s.suspended and not s.is_demo
          and b.plan='pro' and ${paidSubscription}
      )
    ) as allowed`, [user, email], client)
  return result?.allowed === true
}

export async function requirePro(shop: string) {
  if (!(await shopPlan(shop)).pro) throw new Error('Abonnement requis : cette fonction fait partie de la formule Pro.')
}

export async function billingAction(shop: string, email: string, action: string, plan: 'essentiel' | 'pro' = 'essentiel') {
  const launch = await row<{ free: boolean }>('select fidelia_private.launch_free() as free')
  if (launch?.free && action !== 'billing-status') throw new Error('Paiement indisponible pendant le lancement gratuit.')
  const current = await row<{ customer: string | null; subscription: string | null; status: string; paid_until: string | null; sms_credits: number; cancel_at_period_end: boolean; plan: string }>('select * from fidelia.billing where shop_id=$1', [shop])
  if (action === 'billing-status') {
    const config = await row('select grace_days,email_quota,billing_required,free_members from fidelia.shops where id=$1', [shop])
    if (launch?.free) return { prices: {}, billing: current ?? null, config, enabled: false, pro: false, plan: await shopPlan(shop) }
    return { prices: await subscriptionPrices(), billing: current ?? null, config, enabled: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID), pro: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRO_PRICE_ID), smsPack: smsPack()?.credits, plan: await shopPlan(shop) }
  }
  const stripe = stripeClient()
  const home = origin() + '/'
  if (action === 'billing-portal') {
    if (!current?.customer) throw new Error('Paiement : aucun compte de facturation.')
    const portal = await stripe.billingPortal.sessions.create({ customer: current.customer, return_url: home })
    return { url: portal.url }
  }
  if (action !== 'billing-checkout' && action !== 'billing-sms') throw new Error('Action inconnue.')
  const payment = action === 'billing-sms'
  const pack = smsPack()
  const price = payment ? pack?.price : prices()[plan]
  if (!price) throw new Error('Paiement non configuré.')
  if (!payment && current?.subscription && ['active', 'trialing', 'past_due', 'unpaid', 'paused'].includes(current.status))
    throw new Error('Paiement : gérez votre abonnement depuis le portail.')
  const options: Stripe.Checkout.SessionCreateParams = {
    mode: payment ? 'payment' : 'subscription', line_items: [{ price, quantity: 1 }],
    success_url: home + '?paiement=confirme', cancel_url: home + '?paiement=annule',
    client_reference_id: shop, metadata: { shop, purpose: payment ? 'sms' : 'subscription' },
    ...(current?.customer ? { customer: current.customer } : { customer_email: email }),
    ...(payment ? {} : { subscription_data: { metadata: { shop } } }),
  }
  const checkout = await stripe.checkout.sessions.create(options, { idempotencyKey: action + '-' + plan + '-' + shop + '-' + Math.floor(Date.now() / 600000) })
  return { url: checkout.url }
}
export async function applyStripe(stripe: Stripe, event: Stripe.Event) {
  const object = event.data.object
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const checkout = object as Stripe.Checkout.Session
    if (checkout.metadata?.purpose === 'sms' && checkout.payment_status === 'paid') {
      const pack = smsPack()
      const lines = (await stripe.checkout.sessions.listLineItems(checkout.id, { limit: 2 })).data
      if (!pack || !checkout.metadata.shop || lines.length !== 1 || lines[0].price?.id !== pack.price || lines[0].quantity !== 1) return
      await rpc('fidelia_stripe', { p_event: event.id, p_shop: checkout.metadata.shop, p_created: event.created, p_customer: typeof checkout.customer === 'string' ? checkout.customer : null, p_subscription: null, p_status: null, p_until: null, p_cancel: false, p_checkout: checkout.id, p_credits: pack.credits })
      return
    }
  }
  let id: string | undefined
  if (event.type.startsWith('customer.subscription.')) id = (object as Stripe.Subscription).id
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const checkout = object as Stripe.Checkout.Session
    id = typeof checkout.subscription === 'string' ? checkout.subscription : checkout.subscription?.id
  }
  if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
    const invoice = event.data.object as Stripe.Invoice & { subscription?: string | Stripe.Subscription | null }
    const reference = invoice.parent?.subscription_details?.subscription ?? invoice.subscription
    id = typeof reference === 'string' ? reference : reference?.id
  }
  if (!id) return
  await inTransaction(async client => {
    // Sérialise la lecture Stripe et l’écriture locale pour un même abonnement.
    await client.query("select pg_advisory_xact_lock(hashtextextended($1,8))", [id])
    const subscription = await stripe.subscriptions.retrieve(id, { expand: ['latest_invoice'] })
    const shop = subscription.metadata.shop
    const known = prices()
    const item = subscription.items.data.find(entry => entry.price.id === known.essentiel || (known.pro && entry.price.id === known.pro))
    const period = item?.current_period_end
    if (!shop || !period || !item) return
    const latestInvoice = typeof subscription.latest_invoice === 'object' ? subscription.latest_invoice : null
    const paid = subscription.status === 'trialing' || latestInvoice?.status === 'paid'
    const recorded = await rpcValue<boolean>('fidelia_stripe', {
      p_event: event.id, p_shop: shop, p_created: event.created,
      p_customer: typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id,
      p_subscription: subscription.id, p_status: subscription.status,
      p_until: paid ? new Date(period * 1000).toISOString() : null,
      p_cancel: subscription.cancel_at_period_end, p_checkout: null, p_credits: 0,
    }, client)
    if (recorded) await rpc('fidelia_stripe_plan', { p_shop: shop, p_subscription: subscription.id, p_created: event.created, p_plan: item.price.id === known.pro ? 'pro' : 'essentiel' }, client)
  })
}
