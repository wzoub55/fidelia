import 'server-only'
import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { origin, row, rows, rpc, rpcValue } from './db'
import { mailEnabled, sendEmail } from './mailer'
import { emails } from './emails'
import { shopMailOptions } from './members'
import { walletAvailability } from './wallet'
import { parseSmsRates, smsSegments } from './sms'

const campaignSchema = z.object({
  channel: z.enum(['email', 'sms', 'wallet']), segment: z.enum(['near', 'reward', 'absent', 'all']),
  days: z.coerce.number().int().min(1).max(365), subject: z.string().trim().min(2).max(100),
  message: z.string().trim().min(3).max(1600),
}).refine(input => input.channel === 'wallet' ? input.message.length <= 300 : input.segment !== 'all', { message: 'Campagne : audience ou longueur invalide' })
export function smsEnabled() {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_MESSAGING_SERVICE_SID && parseSmsRates(process.env.SMS_RATES ?? '').length)
}
const walletEnabled = () => {
  const { apple, googlePublic } = walletAvailability()
  return apple || googlePublic
}
const campaignChannels = async (shop: string) => {
  const state = await row<{ approved: boolean; free: boolean }>(
    'select email_marketing_approved as approved,fidelia_private.launch_free() as free from fidelia.shops where id=$1 and not suspended', [shop],
  )
  return {
    wallet: walletEnabled(), email: mailEnabled() && Boolean(state?.approved),
    emailApprovalPending: mailEnabled() && state?.approved === false,
    sms: smsEnabled() && state?.free === false,
  }
}
const withdraw = (id: string) => origin() + '/retrait/' + id

export async function campaignAction(actor: string, shop: string, body: Record<string, unknown> & { action: string }, trusted = false) {
  if (body.action === 'campaign-list') {
    const [campaigns, billing] = await Promise.all([
      rows<{ id: string; subject: string; channel: string; segment: string; created_at: string }>('select id,subject,channel,segment,created_at from fidelia.campaigns where shop_id=$1 order by created_at desc limit 30', [shop]),
      row<{ sms_credits: number }>('select sms_credits from fidelia.billing where shop_id=$1', [shop]),
    ])
    const ids = campaigns.map(campaign => campaign.id)
    const [breakdown, returns] = ids.length ? await Promise.all([
      rpc('fidelia_campaign_summary', { p_shop: shop, p_campaigns: ids }),
      rpc('fidelia_campaign_returns', { p_shop: shop, p_campaigns: ids }),
    ]) : [[], []]
    const scheduled = await rows("select id,input,run_at,state,error from fidelia.scheduled_campaigns where shop_id=$1 and (state in ('pending','running') or run_at>now()-interval '7 days') order by run_at desc limit 20", [shop])
    return { campaigns, breakdown, returns, scheduled, credits: billing?.sms_credits ?? 0, ...await campaignChannels(shop) }
  }
  if (body.action === 'campaign-cancel') {
    await rows("update fidelia.scheduled_campaigns set state='canceled' where id=$1 and shop_id=$2 and state='pending'", [z.string().uuid().parse(body.id), shop])
    return { canceled: true }
  }
  if (body.action !== 'campaign-quote' && body.action !== 'campaign-send') throw new Error('Action inconnue.')
  const input = campaignSchema.parse(body)
  const key = body.action === 'campaign-send' ? z.string().uuid().parse(body.key) : undefined
  if (key && await row('select 1 from fidelia.campaigns where id=$1 and shop_id=$2', [key, shop])) return { queued: true }
  const channels = await campaignChannels(shop)
  if (input.channel === 'email' && channels.emailApprovalPending) throw new Error('Campagne e-mail : validation du commerce requise.')
  if (!channels[input.channel]) throw new Error('Campagne indisponible : ce canal est désactivé.')
  // Envoi programmé : les destinataires sont recalculés au moment de l’envoi (accords et désinscriptions à jour).
  if (key && !trusted && body.at) {
    const at = new Date(z.string().parse(body.at))
    if (!(at.getTime() > Date.now() + 5 * 60000) || at.getTime() > Date.now() + 60 * 86400000) throw new Error('Campagne : choisissez une date entre 5 minutes et 60 jours.')
    if (input.channel === 'sms') throw new Error('Campagne SMS : seul l’envoi immédiat avec devis est disponible.')
    await rows('insert into fidelia.scheduled_campaigns(id,shop_id,actor,input,run_at) values($1,$2,$3,$4,$5) on conflict do nothing', [key, shop, actor, JSON.stringify(input), at.toISOString()])
    return { scheduled: true, at: at.toISOString() }
  }
  if (input.channel === 'wallet') {
    const targets = await rpc('fidelia_wallet_targets', { p_shop: shop, p_segment: input.segment, p_days: input.days })
    if (!key) return { count: targets.length, credits: 0, zones: {}, skipped: 0, sample: input.message, signature: 'wallet' }
    const sent = await rpcValue<number>('fidelia_wallet_broadcast', { p_id: key, p_actor: actor, p_shop: shop, p_segment: input.segment, p_days: input.days, p_subject: input.subject, p_message: input.message })
    return { queued: true, count: sent }
  }
  const [target, profile] = await Promise.all([
    rpc<{ id: string; phone: string }>('fidelia_targets', { p_shop: shop, p_channel: input.channel, p_segment: input.segment, p_days: input.days }),
    row<{ name: string; booking_url: string | null }>('select name,booking_url from fidelia.shops where id=$1', [shop]),
  ])
  if (!profile) throw new Error('Campagne indisponible.')
  if (target.length > 1000) throw new Error('Campagne limitée à 1 000 destinataires. Affinez le segment.')
  const text = profile.name + ' : ' + input.message + (profile.booking_url ? '\n\n' + profile.booking_url : '')
  const sample = text + '\n\nRetrait : ' + withdraw('00000000-0000-0000-0000-000000000000')
  const rates = parseSmsRates(process.env.SMS_RATES ?? '')
  const zones: Record<string, { people: number; segments: number; credits: number }> = {}
  let skipped = 0
  const recipients = target.flatMap(member => {
    const id = randomUUID()
    const content = text + '\n\nRetrait : ' + withdraw(id)
    if (input.channel === 'email') return [{ id, card: member.id, body: content, credits: 0 }]
    const rate = member.phone ? rates.find(rate => member.phone.startsWith(rate.prefix)) : undefined
    if (!rate) { skipped++; return [] }
    const segments = smsSegments(content)
    const credits = segments * rate.credits
    const totals = zones[rate.prefix] ??= { people: 0, segments: 0, credits: 0 }
    totals.people++; totals.segments += segments; totals.credits += credits
    return [{ id, card: member.id, body: content, credits }]
  })
  const credits = recipients.reduce((total, item) => total + item.credits, 0)
  const signature = createHash('sha256').update(JSON.stringify([input, sample, recipients.map(item => [item.card, item.credits]), skipped])).digest('hex')
  if (!key) return { count: recipients.length, credits, zones, skipped, sample, signature }
  if (!trusted && signature !== body.signature) throw new Error('Campagne actualisée. Recalculez le devis.')
  await rpc('fidelia_queue', { p_id: key, p_actor: actor, p_shop: shop, p_channel: input.channel, p_segment: input.segment, p_days: input.days, p_subject: input.subject, p_message: input.message, p_recipients: recipients })
  return { queued: true }
}

type Delivery = { id: string; shop_id: string; card_id: string; campaign_id: string; channel: 'sms' | 'email'; body: string }
export async function deliveryStatus(id: string | null, provider: string | null, state: string, options: { retry?: boolean; refund?: boolean; exclusion?: string } = {}) {
  await rpc('fidelia_delivery_status', { p_id: id, p_provider: provider, p_state: state, p_retry: options.retry ?? false, p_refund: options.refund ?? false, p_exclusion: options.exclusion ?? null })
}
function twilioAuth() {
  return 'Basic ' + Buffer.from(process.env.TWILIO_ACCOUNT_SID + ':' + process.env.TWILIO_AUTH_TOKEN).toString('base64')
}
async function sendSms(to: string, row: Delivery, body: string) {
  if (!smsEnabled()) { await deliveryStatus(row.id, null, 'excluded', { refund: true }); return }
  try {
    const response = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + process.env.TWILIO_ACCOUNT_SID + '/Messages.json', {
      method: 'POST', headers: { Authorization: twilioAuth() }, signal: AbortSignal.timeout(12000),
      body: new URLSearchParams({ To: to, MessagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID!, Body: body, StatusCallback: origin() + '/api/webhooks/twilio?id=' + row.id }),
    })
    const result = await response.json()
    if (response.ok && result.sid) await deliveryStatus(row.id, result.sid, 'accepted')
    else if (response.status >= 400 && response.status < 500) await deliveryStatus(row.id, null, 'failed', { refund: true })
    else await deliveryStatus(row.id, null, 'uncertain')
  } catch {
    // Keep the reservation until a signed callback confirms the outcome.
    await deliveryStatus(row.id, null, 'uncertain')
  }
}
export async function runCampaignJobs() {
  const work = await rpc<Delivery>('fidelia_claim_deliveries')
  return Promise.all(work.map(async delivery => {
    const [card, campaign, allowed] = await Promise.all([
      row<{ email: string; phone: string }>('select email,phone from fidelia.cards where id=$1 and shop_id=$2', [delivery.card_id, delivery.shop_id]),
      row<{ subject: string; name: string; color: string }>('select k.subject,s.name,s.color from fidelia.campaigns k join fidelia.shops s on s.id=k.shop_id where k.id=$1 and k.shop_id=$2', [delivery.campaign_id, delivery.shop_id]),
      rpcValue<boolean>('fidelia_delivery_allowed', { p_id: delivery.id }),
    ])
    if (!allowed || !card || !campaign) {
      await deliveryStatus(delivery.id, null, 'excluded', { refund: true })
      return false
    }
    // Les envois automatiques portent un lien de retrait calculé au dernier moment.
    const body = delivery.body.replace('{{retrait}}', withdraw(delivery.id))
    if (delivery.channel === 'sms') await sendSms(card.phone, delivery, body)
    else {
      try {
        // Le lien de retrait figure dans le pied de l’e-mail et dans l’en-tête de désinscription en un clic.
        const text = body.replace(/\n\nRetrait : \S+\s*$/, '')
        const mail = emails.campaign({ id: delivery.shop_id, name: campaign.name, color: campaign.color }, campaign.subject, text, withdraw(delivery.id))
        const id = await sendEmail(card.email, mail, 'campaign-' + delivery.id, { ...(await shopMailOptions(delivery.shop_id)), unsubscribe: origin() + '/api/membre/retrait/' + delivery.id })
        await deliveryStatus(delivery.id, id, 'accepted')
      } catch (error) {
        // Refus définitif du serveur SMTP (5xx) : adresse invalide, exclue des prochains envois.
        const code = (error as { responseCode?: number }).responseCode
        if (code && code >= 550) await deliveryStatus(delivery.id, null, 'failed', { exclusion: 'Adresse e-mail invalide' })
        else await deliveryStatus(delivery.id, null, 'uncertain')
      }
    }
    return true
  }))
}
export async function runAutomations() {
  return rpcValue<number>('fidelia_run_automations', { p_origin: origin() })
}
export async function reconcileSms(id: string, sid: string) {
  const response = await fetch('https://api.twilio.com/2010-04-01/Accounts/' + process.env.TWILIO_ACCOUNT_SID + '/Messages/' + encodeURIComponent(sid) + '.json', { headers: { Authorization: twilioAuth() }, signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error('SMS : rapprochement indisponible.')
  const current = await response.json()
  if (current.status === 'delivered' || current.status === 'read') await deliveryStatus(id, sid, 'delivered')
  else if (['failed', 'undelivered', 'canceled'].includes(current.status)) {
    await deliveryStatus(id, sid, 'failed', { refund: current.price !== null && Number(current.price) === 0 })
  } else await deliveryStatus(id, sid, 'accepted')
}

/** Lance les campagnes programmées arrivées à échéance. */
export async function runScheduledCampaigns() {
  const due = await rows<{ id: string; shop_id: string; actor: string; lease: string; input: Record<string, unknown> }>(`update fidelia.scheduled_campaigns set state='running',lease=gen_random_uuid(),lease_until=now()+interval '5 minutes'
    where id in (select id from fidelia.scheduled_campaigns where run_at<=now()
      and (state='pending' or (state='running' and lease_until<=now())) order by run_at limit 5 for update skip locked)
    returning id,shop_id,actor,lease,input`)
  for (const item of due) {
    let errorText: string | null = null
    try {
      await campaignAction(item.actor, item.shop_id, { ...item.input, action: 'campaign-send', key: item.id }, true)
    } catch (error) {
      errorText = error instanceof Error ? error.message.slice(0, 200) : 'Échec'
    }
    await rows(`with finished as (
      update fidelia.scheduled_campaigns set state=$3,error=$4,lease=null,lease_until=null
      where id=$1 and lease=$2 returning shop_id
    ) insert into fidelia.notices(shop_id,kind,title,body,link)
      select shop_id,'campaign',$5,$6,'/?vue=campagnes' from finished`, [
      item.id, item.lease, errorText === null ? 'done' : 'failed', errorText,
      errorText === null ? 'Campagne programmée mise en file' : 'Campagne programmée non envoyée',
      errorText ?? String(item.input.subject ?? ''),
    ])
  }
  return due.length
}
