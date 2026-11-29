import 'server-only'
import { origin, row, rows, rpcValue } from './db'
import { emails, type Brand } from './emails'
import { mailEnabled, sendEmail } from './mailer'
import { euros } from './model'
import { addNotice } from './features'

const brandOf = (shop: string) => row<Brand>('select id,name,color from fidelia.shops where id=$1', [shop])
/** Envoie une notification aux gérants, une seule fois par (type, période). */
export async function notifyManagers(shop: string, kind: string, period: string, subject: string, title: string, lines: string[], button?: { label: string; url: string }) {
  const fresh = await row('insert into fidelia.manager_notices(shop_id,kind,period) values($1,$2,$3) on conflict do nothing returning 1', [shop, kind, period])
  if (!fresh) return 0
  // Aussi visible dans la cloche de l’application.
  await addNotice(shop, kind, title, lines[0] ?? '', button?.url.replace(origin(), '') ?? null)
  const [brand, managers] = await Promise.all([brandOf(shop), rows<{ email: string }>("select email from fidelia.staff where shop_id=$1 and role='manager'", [shop])])
  if (!brand || (!mailEnabled() && process.env.NODE_ENV === 'production')) return 0
  const mail = emails.manager(brand, subject, title, lines, button)
  await Promise.all(managers.map(manager => sendEmail(manager.email, mail, 'notice-' + shop + '-' + kind + '-' + period + '-' + manager.email).catch(error => console.error(error))))
  return managers.length
}

type Due = { id: string; kind: string; period: string; paid_until?: string; members?: number; free_members?: number }
/** Résumé hebdomadaire (lundi 9 h), fin d’abonnement proche et formule gratuite presque pleine. */
export async function runManagerNotices() {
  const due = await rows<Due>(`
    select s.id,'digest' as kind,to_char(now() at time zone s.timezone,'IYYY-IW') as period,null::timestamptz as paid_until,null::int as members,null::int as free_members from fidelia.shops s
      where not s.suspended and not s.is_demo and extract(isodow from now() at time zone s.timezone)=1 and extract(hour from now() at time zone s.timezone)>=9
    union all
    select s.id,'billing',(b.paid_until at time zone s.timezone)::date::text,b.paid_until,null,null from fidelia.shops s join fidelia.billing b on b.shop_id=s.id
      where not s.suspended and b.paid_until between now() and now()+interval '7 days' and (b.cancel_at_period_end or b.status in ('past_due','unpaid'))
    union all
    select s.id,'free-limit',to_char(now(),'YYYY-MM'),null,null,s.free_members from fidelia.shops s left join fidelia.billing b on b.shop_id=s.id
      where not fidelia_private.launch_free() and not s.suspended and not s.is_demo and s.billing_required and (b.paid_until is null or b.paid_until<now())
        and (select count(*) from fidelia.cards c where c.shop_id=s.id and c.archived_at is null)>=s.free_members*0.9`)
  const fresh = (await Promise.all(due.map(item => row('select 1 from fidelia.manager_notices where shop_id=$1 and kind=$2 and period=$3', [item.id, item.kind, item.period]).then(found => found ? null : item)))).filter(Boolean) as Due[]
  let sent = 0
  for (const item of fresh.slice(0, 50)) {
    if (item.kind === 'digest') {
      const [metrics, insights] = await Promise.all([
        rpcValue<{ purchases: number; available: number; absent: number }>('fidelia_metrics', { p_shop: item.id }),
        rpcValue<{ visits: number; newMembers: number; revenue: number; inWallet: number; members: number }>('fidelia_insights', { p_shop: item.id, p_days: 7 }),
      ])
      if (!insights || !metrics) continue
      sent += await notifyManagers(item.id, item.kind, item.period, 'Votre semaine avec Rudia', 'Le résumé de votre semaine', [
        insights.visits + ' passage(s) payés, ' + insights.newMembers + ' nouveau(x) membre(s)' + (insights.revenue ? ', ' + euros(insights.revenue) + ' de chiffre d’affaires déclaré.' : '.'),
        insights.inWallet + ' carte(s) sur ' + insights.members + ' sont dans un Wallet et peuvent recevoir vos notifications gratuites.',
        metrics.available + ' cadeau(x) attendent d’être remis · ' + metrics.absent + ' habitué(s) ne sont pas revenus depuis 45 jours.',
        metrics.absent > 0 ? 'Idée de la semaine : envoyez-leur une notification Wallet depuis Campagnes.' : 'Idée de la semaine : activez une heure bonus pour remplir vos créneaux calmes.',
      ])
    } else if (item.kind === 'billing') {
      sent += await notifyManagers(item.id, item.kind, item.period, 'Votre abonnement Rudia se termine bientôt', 'Votre abonnement arrive à échéance', ['Votre période payée se termine le ' + new Date(item.period).toLocaleDateString('fr-FR') + '.', 'Après l’échéance, les nouvelles inscriptions, les passages et les campagnes s’arrêtent. Les cadeaux déjà acquis restent utilisables pendant la période de grâce.'], { label: 'Gérer mon abonnement', url: origin() + '/?vue=abonnement' })
    } else {
      sent += await notifyManagers(item.id, item.kind, item.period, 'Votre formule gratuite est presque pleine', 'Limite de la formule gratuite bientôt atteinte', ['Bravo : votre programme compte presque ' + (item.free_members ?? 50) + ' membres, la limite de la formule gratuite.', 'Passez à la formule Essentiel pour continuer à inscrire de nouveaux clients sans interruption.'], { label: 'Voir les formules', url: origin() + '/?vue=abonnement' })
    }
  }
  return sent
}
