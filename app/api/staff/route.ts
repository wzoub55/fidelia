import { NextRequest } from 'next/server'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { asUser, cardSql, configured, inTransaction, movementSql, origin, row, rows, rpc, rpcValue } from '@/lib/db'
import { consumeCode, currentUser, legacySessionCookie, loginWithPassword, requestLogin, sessionCookie, sessionOptions, sessionToken, setVerifiedPassword } from '@/lib/auth'
import { features, markNoticesRead, notices } from '@/lib/features'
import { loadCard, staffMemberAction } from '@/lib/staff-members'
import { ok, fail } from '@/lib/staff-response'
import { mailEnabled, sendEmail } from '@/lib/mailer'
import { emails, type Brand } from '@/lib/emails'
import { notifyManagers } from '@/lib/notify'
import { storageEnabled, storeLogo } from '@/lib/storage'
import { billingAction, canCreateShop, requirePro, shopPlan } from '@/lib/billing'
import { campaignAction } from '@/lib/campaigns'
import { assistantEnabled, draftCampaign, monthlyReport, type ShopContext } from '@/lib/assistant'
import { hash, shopColumns } from '@/lib/public'
import { walletAvailability } from '@/lib/wallet'
import { findTemplate, templateIds } from '@/lib/templates'
import type { Access, Card, Insights, Program } from '@/lib/model'

const uuid = z.string().uuid()
const email = z.email().max(254).transform(value => value.toLowerCase())
const name = z.string().trim().min(2).max(60)
const zone = z.string().min(1).max(80)
const template = z.enum(templateIds)
const purchaseTracking = z.enum(['passage', 'amount']).optional()
const bool = z.union([z.literal('on'), z.boolean()]).optional().transform(value => value === true || value === 'on')
const stamps = z.coerce.number().int().min(0).max(10)
const allowedMessages = ['Carte actualisée', 'Accès refusé', 'Carte introuvable', 'Fuseau horaire invalide', 'Un cadeau est déjà disponible', 'Aucun cadeau disponible', 'La reprise papier', 'Saisissez un motif', 'Aucun mouvement à corriger', 'Cette confirmation', 'Messagerie non configurée', 'Abonnement requis', 'Vérifiez', 'Campagne', 'Quota', 'Crédits', 'SMS', 'Paiement', 'Action inconnue', 'Connexion', 'Assistant IA', 'Partenariat', 'Stockage', 'Passage déjà validé', 'Inscriptions temporairement']
const shopSelect = 'select ' + shopColumns + ',s.current_program from fidelia.shops s'

async function inviteEmail(shop: string, to: string, role: 'manager' | 'seller') {
  if (!mailEnabled() && process.env.NODE_ENV === 'production') return false
  try {
    const brand = await row<Brand>('select id,name,color from fidelia.shops where id=$1', [shop])
    if (!brand) return false
    await sendEmail(to, emails.invite(brand, role), 'invite-' + randomBytes(16).toString('hex'))
    return mailEnabled()
  } catch { return false }
}
const insightDays = z.coerce.number().int().refine(value => [7, 30, 90, 365].includes(value)).default(30)
async function context(shop: string): Promise<ShopContext> {
  const data = await row<{ name: string; category: string | null; reward: string; threshold: number; booking_url: string | null }>('select s.name,s.category,s.booking_url,p.reward,p.threshold from fidelia.shops s join fidelia.programs p on p.id=s.current_program where s.id=$1', [shop])
  if (!data) throw new Error('Accès refusé')
  return { name: data.name, category: data.category, reward: data.reward, threshold: data.threshold, booking: data.booking_url }
}
const access = (user: string) => rows<Access & { shop: Access['shop'] & { current_program: string } }>(
  `select st.role,st.paper,st.marketing,(select to_jsonb(x) from (${shopSelect} where s.id=st.shop_id) x) as shop
   from fidelia.staff st join fidelia.shops s on s.id=st.shop_id where st.user_id=$1 and not s.suspended order by st.created_at`, [user])
async function staffInsights(shop: string, showAmounts: boolean, days = 30) {
  const insights = await rpcValue<Insights>('fidelia_insights', { p_shop: shop, p_days: days })
  if (showAmounts || !insights) return insights
  return { ...insights, revenueToday: null, revenue: null, basket: null, withAmount: null, top: [] }
}

export async function POST(request: NextRequest) {
  if (!configured()) return request.headers.get('sec-fetch-site') === 'cross-site' ? fail('Accès refusé', 403) :
    (await request.json().catch(() => null))?.action === 'bootstrap' ? ok({ state: 'unconfigured' }) : fail('Configuration de la base de données requise.', 503)
  if (request.headers.get('origin') && request.headers.get('origin') !== origin()) return fail('Accès refusé', 403)
  try {
    const body = z.object({ action: z.string().max(35) }).passthrough().parse(await request.json())
    if (body.action === 'login') {
      await requestLogin(email.parse(body.email))
      return ok({ sent: true })
    }
    if (body.action === 'login-code' || body.action === 'login-password') {
      const address = email.parse(body.email)
      let signed
      if (body.action === 'login-password') {
        signed = await loginWithPassword(address, z.string().min(1).max(256).parse(body.password))
        if (!signed) return fail('Adresse e-mail ou mot de passe incorrect.', 401)
      } else {
        const password = z.string().min(15).max(256).optional().parse(body.newPassword)
        signed = await consumeCode(address, z.string().regex(/^\d{6}$/).parse(String(body.code).replace(/\s/g, '')))
        if (signed && password) signed = await setVerifiedPassword(signed, password)
        if (!signed) return fail('Connexion : demandez un nouveau code.', 422)
      }
      const response = ok({ done: true })
      response.cookies.set(sessionCookie, await sessionToken(signed), sessionOptions(!['localhost', '127.0.0.1'].includes(request.nextUrl.hostname)))
      return response
    }
    if (body.action === 'logout') {
      const response = ok({ done: true })
      response.cookies.delete(sessionCookie)
      response.cookies.delete(legacySessionCookie)
      return response
    }
    const user = await currentUser()
    if (!user) return body.action === 'bootstrap' ? ok({ state: 'guest', features: await features() }) : fail('Connectez-vous pour continuer.', 401)
    const actor = user.id
    const address = user.email
    if (body.action === 'account-erasure') {
      if (body.confirm !== true) return fail('Confirmez votre demande de suppression.', 422)
      if (!mailEnabled()) return fail('Le service est temporairement indisponible. Réessayez plus tard.', 503)
      const limit = await row<{ allowed: boolean }>('select fidelia.fidelia_rate($1,3,3600) as allowed', ['erasure:' + actor])
      if (!limit?.allowed) return fail('Veuillez patienter une heure avant une nouvelle demande.', 429)
      const text = 'Demande confirmée depuis la session du titulaire. Compte : ' + actor + '. Adresse vérifiée : ' + address + '. Traiter la suppression des accès et des données personnelles associées sous 30 jours, puis confirmer au titulaire.'
      await sendEmail('contact@yuky.fr', { subject: 'Rudia — demande de suppression de compte', text, html: '<p>' + text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</p>' }, 'account-erasure-' + actor + '-' + new Date().toISOString().slice(0, 10))
      return ok({ sent: true })
    }
    const admins = (process.env.RUDIA_ADMIN_EMAILS ?? process.env.FIDELIA_ADMIN_EMAILS ?? '').toLowerCase().split(',').map(value => value.trim()).filter(Boolean)
    const storedAdmin = Boolean(await row('select 1 from fidelia.platform_admins where user_id=$1', [actor]))
    const configuredAdmins = process.env.RUDIA_ADMIN_EMAILS ?? process.env.FIDELIA_ADMIN_EMAILS
    const isAdmin = configuredAdmins === undefined ? storedAdmin : admins.includes(address)
    if (isAdmin && !storedAdmin) await rows('insert into fidelia.platform_admins(user_id) values($1) on conflict do nothing', [actor])
    if (!isAdmin && storedAdmin) await rows('delete from fidelia.platform_admins where user_id=$1', [actor])

    if (body.action === 'bootstrap') {
      await rpc('accept_fidelia_invites', { p_actor: actor, p_email: address })
      const [list, mayCreate] = await Promise.all([access(actor), canCreateShop(actor, address)])
      if (!list.length) {
        const state = isAdmin ? 'admin' : mayCreate ? 'onboarding' : 'suspended'
        return ok({ state, canCreateShop: mayCreate, access: list, features: await features(), email: address })
      }
      if (list.length > 1 && !list.some(item => item.shop.id === body.shop)) return ok({ state: 'choose', canCreateShop: mayCreate, access: list, features: await features() })
      const selected = list.find(item => item.shop.id === body.shop) ?? list[0]
      const shop = selected.shop
      const manager = selected.role === 'manager'
      const [program, members, movement, metrics, insights, plan, flags, inbox, total] = await Promise.all([
        row<Program>('select * from fidelia.programs where shop_id=$1 and id=$2', [shop.id, shop.current_program]),
        rows<Card>(cardSql('c.shop_id=$1') + ' order by c.created_at desc limit 50', [shop.id]),
        rows(movementSql('m.shop_id=$1', manager && shop.track_purchase_amounts) + ' order by m.occurred_at desc limit 100', [shop.id]),
        rpcValue('fidelia_metrics', { p_shop: shop.id }),
        staffInsights(shop.id, manager && shop.track_purchase_amounts),
        shopPlan(shop.id),
        features(),
        notices(shop.id, actor),
        row<{ n: number }>('select count(*) as n from fidelia.cards where shop_id=$1 and archived_at is null', [shop.id]),
      ])
      return ok({ state: 'ready', canCreateShop: mayCreate, access: list, dashboard: { shop, access: list, email: address, isAdmin, program, members, membersTotal: total?.n ?? 0, movement, metrics, insights, plan, features: flags, unread: inbox.unread } })
    }
    if (body.action === 'create' || body.action === 'admin-create') {
      if (body.action === 'admin-create' && !isAdmin) return fail('Accès refusé', 403)
      const shopName = name.parse(body.name)
      const manager = body.action === 'admin-create' ? email.parse(body.manager) : undefined
      const tracking = purchaseTracking.parse(body.purchase_tracking)
      const category = z.string().trim().max(40).optional().parse(body.category)
      const model = body.template === 'custom' ? {
        id: 'custom', color: '#663aca', category: name.parse(category),
        threshold: z.coerce.number().int().min(1).max(30).parse(body.threshold),
        purchase: z.string().trim().min(2).max(100).parse(body.purchase),
        reward: z.string().trim().min(2).max(100).parse(body.reward),
      } : findTemplate(template.parse(body.template))
      const slug = shopName.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'boutique'
      const demo = body.action === 'admin-create' ? bool.parse(body.demo) : false
      const shop = await inTransaction(async client => {
        if (!manager) {
          // Deux onglets qui créent le premier commerce doivent vérifier le rattachement à tour de rôle.
          await client.query('select id from fidelia.users where id=$1 for no key update', [actor])
          if (!await canCreateShop(actor, address, client)) return null
        }
        const id = await rpcValue<string>('create_fidelia_shop', { p_actor: actor, p_email: address, p_name: shopName, p_slug: slug + '-' + randomBytes(3).toString('hex'), p_zone: zone.parse(body.timezone), p_template: model.id === 'food' ? 'food' : 'salon', p_manager_email: manager, p_demo: demo }, client)
        if (!id) throw new Error('Établissement non créé.')
        await rows('update fidelia.programs p set threshold=$2,purchase=$3,reward=$4 from fidelia.shops s where s.id=$1 and p.id=s.current_program', [id, model.threshold, model.purchase, model.reward], client)
        await rows('update fidelia.shops set color=$2,category=$3,track_purchase_amounts=$4 where id=$1', [id, model.color, category || model.category, tracking === 'amount'], client)
        return id
      })
      if (!shop) return fail('Votre compte est déjà rattaché à un établissement. Vous pouvez le retrouver dans « Mon établissement ».', 409)
      return ok({ shop, ...(manager ? { sent: await inviteEmail(shop, manager, 'manager') } : {}) })
    }
    if (['admin-list', 'admin-toggle', 'admin-email-approve', 'admin-wallet-retry'].includes(body.action)) {
      if (!isAdmin) return fail('Accès refusé', 403)
      if (body.action === 'admin-toggle') await rpc('fidelia_suspend', { p_shop: uuid.parse(body.shop), p_actor: actor, p_suspend: z.boolean().parse(body.suspend) })
      if (body.action === 'admin-email-approve') await rpc('rudia_approve_marketing', {
        p_shop: uuid.parse(body.shop), p_actor: actor, p_approved: z.boolean().parse(body.approved),
      })
      if (body.action === 'admin-wallet-retry') await rows(
        'update fidelia.wallet_jobs set attempts=0,failed_at=null,last_error=null,next_at=now() where failed_at is not null',
      )
      const [shops, health, flags] = await Promise.all([
        rows("select s.id,s.name,s.slug,s.suspended,s.is_demo,s.created_at,s.email_marketing_approved,(select jsonb_build_object('status',b.status,'paid_until',b.paid_until,'plan',b.plan) from fidelia.billing b where b.shop_id=s.id) as billing from fidelia.shops s order by s.created_at desc limit 200"),
        rpcValue<Record<string, unknown>>('fidelia_health'),
        features(),
      ])
      return ok({ shops, health, features: flags, integrations: { apple: Boolean(process.env.APPLE_PASS_TYPE_ID && process.env.APPLE_TEAM_ID && process.env.APPLE_SIGNER_CERT && process.env.APPLE_SIGNER_KEY && process.env.APPLE_WWDR), google: Boolean(process.env.GOOGLE_WALLET_ISSUER_ID && process.env.GOOGLE_SERVICE_ACCOUNT_JSON), email: mailEnabled(), stockage: storageEnabled(), stripe: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET), ia: assistantEnabled() } })
    }
    if (body.action === 'admin-email-test') {
      // Envoie un exemplaire de chaque modèle d’e-mail pour vérifier le rendu dans une vraie messagerie.
      if (!isAdmin) return fail('Accès refusé', 403)
      const to = email.parse(body.to)
      const brand = await row<Brand & { slug: string; threshold: number; reward: string }>('select s.id,s.name,s.color,s.slug,p.threshold,p.reward from fidelia.shops s join fidelia.programs p on p.id=s.current_program where s.id=$1', [uuid.parse(body.shop)])
      if (!brand) return fail('Accès refusé', 403)
      const sample = origin() + '/inscription/' + brand.slug
      const mails = [
        emails.staffLogin(origin() + '/auth/ouvrir?token=exemple'),
        emails.invite(brand, 'seller'),
        emails.welcome(brand, 'Lina', 'Après ' + brand.threshold + ' achats payés, ' + brand.reward.toLowerCase() + '.', sample, 1),
        emails.recovery(brand, sample),
        emails.campaign(brand, 'Votre cadeau vous attend', 'Bonjour ! Il ne vous manque plus qu’un passage pour obtenir votre récompense. À très vite chez ' + brand.name + '.', origin() + '/retrait/exemple'),
        emails.manager(brand, 'Votre semaine avec Rudia', 'Le résumé de votre semaine', ['12 passage(s) payés, 4 nouveau(x) membre(s), 186,50 € de chiffre d’affaires déclaré.', '9 carte(s) sur 23 sont dans un Wallet.', 'Idée de la semaine : activez une heure bonus pour remplir vos créneaux calmes.']),
      ]
      for (const [index, mail] of mails.entries()) await sendEmail(to, { ...mail, subject: '[Test ' + (index + 1) + '/' + mails.length + '] ' + mail.subject }, 'test-' + Date.now() + '-' + index)
      return ok({ sent: mails.length })
    }
    if (body.action === 'network') {
      // Vue consolidée de tous les établissements que l’utilisateur gère.
      const managed = (await access(actor)).filter(item => item.role === 'manager')
      const shops = await Promise.all(managed.map(async item => ({ id: item.shop.id, name: item.shop.name, metrics: await rpcValue('fidelia_metrics', { p_shop: item.shop.id }), insights: await staffInsights(item.shop.id, item.shop.track_purchase_amounts) })))
      return ok({ shops })
    }

    const shopId = uuid.parse(body.shop)
    const staff = await row<{ role: string; paper: boolean; marketing: boolean; name: string; slug: string; track_purchase_amounts: boolean }>('select st.role,st.paper,st.marketing,s.name,s.slug,s.track_purchase_amounts from fidelia.staff st join fidelia.shops s on s.id=st.shop_id where st.shop_id=$1 and st.user_id=$2 and not s.suspended', [shopId, actor])
    if (!staff) return fail('Accès refusé', 403)
    const manager = staff.role === 'manager'
    const showAmounts = manager && staff.track_purchase_amounts

    if (body.action === 'search' || body.action === 'card' || body.action === 'operate') {
      if (body.action === 'operate') {
        const id = uuid.parse(body.card)
        const spend = z.number().int().min(0).max(10000000).optional().parse(body.spend)
        try {
          await asUser(actor, client => rpc('fidelia_operate', { p_shop: shopId, p_card: id, p_key: uuid.parse(body.key), p_version: z.number().int().nonnegative().parse(body.version), p_kind: z.enum(['purchase', 'reward', 'paper', 'reversal']).parse(body.kind), p_amount: z.number().int().min(0).max(30).optional().parse(body.amount), p_reason: z.string().trim().max(250).optional().parse(body.reason), p_spend: body.kind === 'purchase' ? spend : undefined }, client))
        } catch (error) {
          if (error instanceof Error && error.message.includes('actualisée')) return fail(error.message, 409)
          throw error
        }
        return loadCard(shopId, id, showAmounts)
      }
      const lookup = z.string().trim().max(180).parse(body.query).replace(/^(?:rudia|fidelia):/i, '')
      const ids = (await rpc<{ fidelia_lookup: string }>('fidelia_lookup', { p_actor: actor, p_shop: shopId, p_query: lookup, p_filter: body.action === 'card' ? 'all' : z.enum(['all', 'near', 'reward']).parse(body.filter), p_exact: body.action === 'card' })).map(item => item.fidelia_lookup)
      if (body.action === 'card') return ids.length ? loadCard(shopId, ids[0], showAmounts) : ok({ card: null })
      if (!ids.length) return ok({ cards: [] })
      return ok({ cards: await rows(cardSql('c.shop_id=$1 and c.id=any($2::uuid[])') + ' order by c.created_at desc', [shopId, ids]) })
    }
    const memberResponse = await staffMemberAction(body, shopId, { actor, manager, slug: staff.slug })
    if (memberResponse) return memberResponse
    if (body.action === 'notices' || body.action === 'notices-read') {
      if (body.action === 'notices-read') await markNoticesRead(shopId, actor, z.array(z.number().int().positive()).max(30).parse(body.ids))
      return ok(await notices(shopId, actor))
    }
    if (body.action === 'pulse') {
      // Rafraîchissement léger après un passage : compteurs du jour et journal, sans recharger les membres.
      const [metrics, movement] = await Promise.all([
        rpcValue('fidelia_metrics', { p_shop: shopId }),
        rows(movementSql('m.shop_id=$1', showAmounts) + ' order by m.occurred_at desc limit 100', [shopId]),
      ])
      return ok({ metrics, movement })
    }
    if (body.action === 'insights') return ok({ insights: await staffInsights(shopId, showAmounts, insightDays.parse(body.days)) })
    if (body.action === 'team-leave') {
      const conflict = await rpcValue<string>('rudia_remove_staff', { p_shop: shopId, p_actor: actor, p_target: actor })
      if (conflict) return fail(conflict, 409)
      return ok({ done: true })
    }
    if (body.action === 'ai-draft') {
      if (!manager && !staff.marketing) return fail('Accès refusé', 403)
      await requirePro(shopId)
      const input = z.object({ goal: z.string().trim().min(3).max(400), channel: z.enum(['email', 'sms', 'wallet']), audience: z.string().max(80) }).parse(body)
      return ok({ text: await draftCampaign(await context(shopId), input.goal, input.channel, input.audience) })
    }
    if (body.action.startsWith('campaign-')) {
      if (!manager && !staff.marketing) return fail('Accès refusé', 403)
      return ok(await campaignAction(actor, shopId, body))
    }
    if (!manager) return fail('Accès refusé', 403)
    if (body.action === 'profile-save') {
      const input = z.object({
        name: name.optional(), category: z.string().trim().max(40).optional(),
        purchase_tracking: purchaseTracking,
        address: z.string().trim().max(160), phone: z.string().trim().max(30), hours: z.string().trim().max(300),
        website: z.union([z.literal(''), z.url({ protocol: /^https$/ })]), instagram: z.string().trim().max(60).transform(value => value.replace(/^@/, '')),
        contact_email: z.union([z.literal(''), email]), min_interval_minutes: z.coerce.number().int().min(0).max(1440),
        stamps_validity_months: z.union([z.literal(''), z.literal(null), z.coerce.number().int().min(1).max(36)]), reward_validity_days: z.union([z.literal(''), z.literal(null), z.coerce.number().int().min(7).max(365)]),
      }).parse(body)
      const empty = (value: unknown) => value === '' || value === null ? null : value
      const shop = await inTransaction(async client => {
        const updated = await row(`update fidelia.shops s set address=$2,phone=$3,hours=$4,website=$5,instagram=$6,contact_email=$7,
            min_interval_minutes=$8,stamps_validity_months=$9,reward_validity_days=$10,track_purchase_amounts=coalesce($11,s.track_purchase_amounts),
            name=coalesce($12,s.name),category=case when $13::text is null then s.category else nullif($13,'') end
          from fidelia.staff st where s.id=$1 and not s.suspended and st.shop_id=s.id and st.user_id=$14 and st.role='manager'
          returning ${shopColumns},s.current_program`,
          [shopId, empty(input.address), empty(input.phone), empty(input.hours), empty(input.website), empty(input.instagram), empty(input.contact_email),
            input.min_interval_minutes, empty(input.stamps_validity_months), empty(input.reward_validity_days),
            input.purchase_tracking === undefined ? null : input.purchase_tracking === 'amount', input.name, input.category, actor], client)
        if (!updated) return
        // Même ordre de verrouillage que les autres mises à jour des cartes Wallet.
        await client.query('select pg_advisory_xact_lock(1492026)')
        await rows(`with changed as (update fidelia.cards set wallet_tag=wallet_tag,updated_at=clock_timestamp() where shop_id=$1 and archived_at is null returning id,version)
          insert into fidelia.wallet_jobs(card_id,shop_id,version) select id,$1,version from changed on conflict(card_id) do update set version=excluded.version,next_at=now(),attempts=0`, [shopId], client)
        return updated
      })
      return shop ? ok({ shop }) : fail('Accès refusé', 403)
    }
    if (body.action === 'shop-close') {
      if (z.string().trim().parse(body.confirm).toLowerCase() !== staff.name.toLowerCase()) return fail('Vérifiez : saisissez exactement le nom de l’établissement.', 422)
      const cards = await rpcValue<number>('fidelia_close_shop', { p_actor: actor, p_shop: shopId })
      return ok({ closed: true, cards })
    }
    if (body.action.startsWith('billing-')) return ok(await billingAction(shopId, address, body.action, z.enum(['essentiel', 'pro']).optional().parse(body.plan)))
    if (body.action === 'program') {
      const params = z.object({ purchase: z.string().trim().min(2).max(100), reward: z.string().trim().min(2).max(100), threshold: z.coerce.number().int().min(1).max(30), color: z.string().regex(/^#[0-9a-f]{6}$/i), logo: z.union([z.literal(''), z.string().max(100000).regex(/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i), z.string().regex(/^\/api\/wallet\/image\/[0-9a-f-]{36}\/logo\?v=[0-9a-f]{10}$/)]), booking: z.union([z.literal(''), z.url({ protocol: /^https$/ })]), timezone: zone }).parse(body)
      // L’adresse du logo actuel signifie « inchangé » : on conserve l’image enregistrée.
      // Un nouveau logo part sur Cloudflare R2 quand le stockage est configuré.
      const uploading = params.logo.startsWith('data:')
      if (uploading && body.logoAuthorization !== 'logo-v1') return fail('Confirmez que vous disposez des droits sur ce logo avant de l’enregistrer.', 422)
      const uploaded = uploading ? await storeLogo(shopId, params.logo) : null
      await inTransaction(async client => {
        const current = await row<{ logo: string | null }>('select logo from fidelia.shops where id=$1 for update', [shopId], client)
        const logo = params.logo.startsWith('/api/') ? current?.logo ?? null : uploaded
        await rpc('update_fidelia_program', { p_actor: actor, p_shop: shopId, p_purchase: params.purchase, p_reward: params.reward, p_threshold: params.threshold, p_color: params.color, p_logo: logo, p_booking: params.booking || null, p_zone: params.timezone }, client)
        if (uploaded && current?.logo !== uploaded) {
          await client.query('insert into fidelia.admin_audit(shop_id,actor,action,details) values($1,$2,$3,$4)', [shopId, actor, 'logo_authorized', { version: 'logo-v1', digest: hash(params.logo) }])
        }
      })
      return ok({ done: true })
    }
    if (body.action === 'growth' || body.action === 'growth-save') {
      if (body.action === 'growth-save') {
        const hour = z.object({ days: z.array(z.number().int().min(1).max(7)).min(1).max(7), start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/), multiplier: z.union([z.literal(2), z.literal(3)]) })
        const settings = z.object({
          welcome_stamps: stamps, referral_stamps: stamps, birthday_stamps: stamps, happy_hours: z.array(hour).max(7),
          review_url: z.union([z.literal(''), z.url({ protocol: /^https$/ })]), partner_offer: z.string().trim().max(120),
          latitude: z.number().min(-90).max(90).nullable(), longitude: z.number().min(-180).max(180).nullable(),
        }).refine(value => (value.latitude === null) === (value.longitude === null)).parse(body.settings)
        if (settings.happy_hours.length) await requirePro(shopId)
        await rpc('fidelia_growth', { p_actor: actor, p_shop: shopId, p_settings: settings })
      }
      const [shop, key] = await Promise.all([
        row(shopSelect + ' where s.id=$1', [shopId]),
        row<{ set: boolean }>('select api_key_hash is not null as set from fidelia.shops where id=$1', [shopId]),
      ])
      return ok({ shop, apiKey: key?.set ?? false, assistant: assistantEnabled() })
    }
    if (body.action === 'api-key') {
      await requirePro(shopId)
      const secret = 'rud_' + randomBytes(24).toString('base64url')
      await rows('update fidelia.shops set api_key_hash=$2 where id=$1', [shopId, hash(secret)])
      return ok({ key: secret, endpoint: origin() + '/api/caisse/v1/passages' })
    }
    if (body.action === 'automations' || body.action === 'automation-save' || body.action === 'automation-hour') {
      if (body.action === 'automation-hour') await rows('update fidelia.shops set automation_hour=$2 where id=$1', [shopId, z.coerce.number().int().min(6).max(21).parse(body.hour)])
      if (body.action === 'automation-save') {
        const input = z.object({ kind: z.enum(['birthday', 'winback', 'near']), enabled: z.boolean(), channel: z.enum(['wallet', 'email']), days: z.coerce.number().int().min(7).max(365), message: z.string().trim().min(3).max(300) }).parse(body)
        if (input.enabled) await requirePro(shopId)
        if (input.enabled && input.channel === 'email' && !(await row(
          'select 1 from fidelia.shops where id=$1 and email_marketing_approved', [shopId],
        ))) throw new Error('Campagne e-mail : validation du commerce requise.')
        const wallet = walletAvailability()
        if (input.enabled && input.channel === 'wallet' && !wallet.apple && !wallet.googlePublic) throw new Error('Campagne indisponible : aucun Wallet configuré.')
        if (input.enabled && input.channel === 'email' && !mailEnabled()) throw new Error('Messagerie non configurée : choisissez la notification Wallet ou configurez Resend.')
        await rows(`insert into fidelia.automations(shop_id,kind,enabled,channel,days,message) values($1,$2,$3,$4,$5,$6)
          on conflict(shop_id,kind) do update set enabled=excluded.enabled,channel=excluded.channel,days=excluded.days,message=excluded.message,updated_at=now()`, [shopId, input.kind, input.enabled, input.channel, input.days, input.message])
      }
      const [list, runs] = await Promise.all([
        rows('select kind,enabled,channel,days,message from fidelia.automations where shop_id=$1', [shopId]),
        rows("select kind,count(*) as total from fidelia.automation_runs where shop_id=$1 and at>now()-interval '30 days' group by kind", [shopId]),
      ])
      const hour = await row<{ automation_hour: number }>('select automation_hour from fidelia.shops where id=$1', [shopId])
      return ok({ automations: list, runs, hour: hour?.automation_hour ?? 10 })
    }
    if (body.action.startsWith('partner')) {
      if (body.action === 'partner-request') {
        const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,80}$/).parse(String(body.slug).replace(/^.*\/(inscription|quartier)\//, '').replace(/[?#].*$/, ''))
        const target = await row<{ id: string }>('select id from fidelia.shops where slug=$1 and not suspended and not is_demo', [slug])
        if (!target || target.id === shopId) throw new Error('Partenariat : établissement introuvable.')
        const created = await row('insert into fidelia.partnerships(requester,target) values($1,$2) on conflict do nothing returning id', [shopId, target.id])
        if (created) await notifyManagers(target.id, 'partner', shopId, staff.name + ' vous propose un partenariat', 'Nouvelle demande de partenariat',
          [staff.name + ' souhaite échanger des clients avec vous : chaque carte affichera l’offre de l’autre commerce.', 'Acceptez ou refusez la demande depuis l’écran Quartier de votre espace.'], { label: 'Voir la demande', url: origin() + '/?vue=quartier' }).catch(error => console.error(error))
      }
      if (body.action === 'partner-accept') {
        const accepted = await row<{ requester: string }>('update fidelia.partnerships set accepted_at=now() where id=$1 and target=$2 and accepted_at is null returning requester', [uuid.parse(body.id), shopId])
        if (accepted) await notifyManagers(accepted.requester, 'partner-accepted', shopId, staff.name + ' a accepté votre partenariat', 'Partenariat accepté',
          ['Vos cartes affichent désormais l’offre de ' + staff.name + ', et inversement.', 'Pensez à renseigner votre propre offre partenaire dans Croissance.'], { label: 'Voir mes partenaires', url: origin() + '/?vue=quartier' }).catch(error => console.error(error))
      }
      if (body.action === 'partner-remove') await rows('delete from fidelia.partnerships where id=$1 and (requester=$2 or target=$2)', [uuid.parse(body.id), shopId])
      if (body.action !== 'partners' && body.action !== 'partner-request' && body.action !== 'partner-accept' && body.action !== 'partner-remove') return fail('Action inconnue.', 404)
      return ok({ partners: await rows(`select x.id,x.accepted_at,x.requester=$1 as outgoing,s.name,s.slug,s.partner_offer as offer from fidelia.partnerships x
        join fidelia.shops s on s.id=case when x.requester=$1 then x.target else x.requester end where x.requester=$1 or x.target=$1 order by x.created_at desc`, [shopId]) })
    }
    if (body.action === 'ai-report') {
      await requirePro(shopId)
      const [metrics, insights] = await Promise.all([rpcValue<Record<string, unknown>>('fidelia_metrics', { p_shop: shopId }), staffInsights(shopId, showAmounts)])
      const { top, ...anonymous } = insights ?? {}
      void top
      return ok({ text: await monthlyReport(await context(shopId), { ...metrics, ...anonymous }) })
    }
    if (body.action === 'team' || body.action === 'team-invite' || body.action === 'team-revoke' || body.action === 'team-edit') {
      if (body.action === 'team-invite') {
        const to = email.parse(body.email)
        if (await row('select 1 from fidelia.staff where shop_id=$1 and email=$2', [shopId, to])) return fail('Cette personne fait déjà partie de l’équipe.', 409)
        const role = z.enum(['seller', 'manager']).default('seller').parse(body.role)
        await rows(`insert into fidelia.invites(shop_id,email,role,paper,marketing,expires_at) values($1,$2,$3,$4,$5,now()+interval '7 days')
          on conflict(shop_id,email) do update set role=excluded.role,paper=excluded.paper,marketing=excluded.marketing,expires_at=excluded.expires_at`, [shopId, to, role, role === 'manager' || bool.parse(body.paper), role === 'manager' || bool.parse(body.marketing)])
        return ok({ sent: await inviteEmail(shopId, to, role) })
      }
      if (body.action === 'team-revoke') {
        const id = uuid.parse(body.user)
        if (id === actor) return fail('Accès refusé : utilisez « Quitter l’établissement ».', 409)
        if (body.pending === true) await rows('delete from fidelia.invites where shop_id=$1 and id=$2', [shopId, id])
        else {
          const conflict = await rpcValue<string>('rudia_remove_staff', { p_shop: shopId, p_actor: actor, p_target: id })
          if (conflict) return fail(conflict, 409)
        }
      }
      if (body.action === 'team-edit') await rows("update fidelia.staff set paper=$3,marketing=$4 where shop_id=$1 and role='seller' and user_id=$2", [shopId, uuid.parse(body.user), bool.parse(body.paper), bool.parse(body.marketing)])
      const [members, invites] = await Promise.all([
        rows('select user_id,email,role,paper,marketing from fidelia.staff where shop_id=$1 order by created_at', [shopId]),
        rows('select id,email,role,paper,marketing,expires_at from fidelia.invites where shop_id=$1 and expires_at>now()', [shopId]),
      ])
      return ok({ members, invites })
    }
    return fail('Action inconnue.', 404)
  } catch (error) {
    if (error instanceof z.ZodError) return fail('Vérifiez les champs du formulaire.', 400)
    if (error instanceof Error && allowedMessages.some(prefix => error.message.startsWith(prefix))) return fail(error.message, 422)
    console.error(error)
    return fail('Une erreur serveur empêche cette action. Réessayez.', 500)
  }
}
