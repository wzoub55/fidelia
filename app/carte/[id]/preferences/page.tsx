import { notFound, redirect } from 'next/navigation'
import { PublicLayout } from '@/components/public-layout'
import { cardAuth, walletCard } from '@/lib/public'
import { row, rows } from '@/lib/db'
export const dynamic = 'force-dynamic'
export default async function Preferences({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await cardAuth(id))) redirect('/carte/' + id)
  const card = await walletCard(id)
  if (!card || card.archived_at) notFound()
  const [consent, walletOff] = await Promise.all([
    rows<{ channel: string; allowed: boolean }>('select channel,allowed from fidelia.consent where card_id=$1 and shop_id=$2', [id, card.shop_id]),
    row("select 1 from fidelia.marketing_exclusions where card_id=$1 and shop_id=$2 and channel='wallet'", [id, card.shop_id]),
  ])
  const channels = [{ id: 'email', label: 'Offres par e-mail', on: consent.find(item => item.channel === 'email')?.allowed }, { id: 'sms', label: 'Offres par SMS', on: consent.find(item => item.channel === 'sms')?.allowed }, { id: 'wallet', label: 'Notifications sur la carte Wallet', on: !walletOff }]
  return <PublicLayout><section className="panel public-panel stack"><h1>Mes préférences</h1><p>Les messages facultatifs de {card.shop.name}. Les mises à jour de votre solde restent affichées.</p>
    {channels.map(channel => <form key={channel.id} className="manage-item" action="/api/membre/preferences" method="post"><input name="id" type="hidden" value={id} /><input name="channel" type="hidden" value={channel.id} /><span>{channel.label}</span>{channel.on ? <button className="btn outline">Désactiver</button> : <span className="pill">Désactivé</span>}</form>)}
    <a className="btn primary" href={'/carte/' + id}>Revenir à ma carte</a></section></PublicLayout>
}
