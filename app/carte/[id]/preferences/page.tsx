import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { PublicLayout } from '@/components/public-layout'
import { cardAuth, walletCard } from '@/lib/public'
import { features } from '@/lib/features'
import { row, rows } from '@/lib/db'
export const dynamic = 'force-dynamic'
export default async function Preferences({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ etat?: string }> }) {
  const { id } = await params
  const status = (await searchParams).etat
  if (!(await cardAuth(id))) redirect('/carte/' + id)
  const card = await walletCard(id)
  if (!card || card.archived_at) notFound()
  const [consent, walletOff, flags] = await Promise.all([
    rows<{ channel: string; allowed: boolean }>('select channel,allowed from fidelia.consent where card_id=$1 and shop_id=$2', [id, card.shop_id]),
    row("select 1 from fidelia.marketing_exclusions where card_id=$1 and shop_id=$2 and channel='wallet'", [id, card.shop_id]),
    features(),
  ])
  const channels = [
    { id: 'wallet', available: flags.apple || flags.google, label: 'Messages sur la carte Wallet', hint: 'Au plus un par jour, sur l’écran verrouillé', on: !walletOff },
    { id: 'email', available: flags.email, label: 'Offres par e-mail', hint: card.email_verified_at ? card.email : 'Confirmez d’abord votre adresse e-mail', on: Boolean(consent.find(item => item.channel === 'email')?.allowed) },
    { id: 'sms', available: flags.sms, label: 'Offres par SMS', hint: card.phone || 'Ajoutez un numéro dans « Mes données »', on: Boolean(consent.find(item => item.channel === 'sms')?.allowed) },
  ]
  return <PublicLayout><section className="panel public-panel stack">
    <a className="back-link" href={'/carte/' + id}><ArrowLeft size={16} /> Ma carte</a>
    <div><h1>Notifications et offres</h1><p className="muted">Messages facultatifs de {card.shop.name}. Votre solde et vos cadeaux restent toujours à jour.</p></div>
    {status === 'ok' && <p className="toast" role="status">Préférence enregistrée.</p>}
    {status === 'telephone' && <p className="form-error" role="alert">Ajoutez d’abord un numéro de téléphone dans « Mes données ».</p>}
    {status === 'erreur' && <p className="form-error" role="alert">La préférence n’a pas pu être enregistrée.</p>}
    <div className="switch-list">{channels.filter(channel => channel.available || (channel.id !== 'wallet' && channel.on) || (channel.id === 'wallet' && card.wallet_added_at && channel.on)).map(channel => <form key={channel.id} action="/api/membre/preferences" method="post" className="switch-row">
      <input name="id" type="hidden" value={id} /><input name="channel" type="hidden" value={channel.id} /><input name="enable" type="hidden" value={channel.on ? '0' : '1'} />
      <span><strong>{channel.label}</strong><small>{channel.hint}</small></span>
      <button className={'switch-button' + (channel.on ? ' on' : '')} role="switch" aria-checked={channel.on} aria-label={(channel.on ? 'Désactiver : ' : 'Activer : ') + channel.label}><i /></button>
    </form>)}</div>
    <p className="fine-print">Chaque changement est enregistré avec sa date, conformément aux règles de la CNIL.</p>
  </section></PublicLayout>
}
