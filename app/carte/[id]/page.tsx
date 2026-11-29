import { notFound } from 'next/navigation'
import QRCode from 'qrcode'
import { Apple, CreditCard, Share2, Star, Store } from 'lucide-react'
import { PublicLayout, PassPreview } from '@/components/public-layout'
import { cardAuth, walletCard } from '@/lib/public'
import { referralLink, walletAvailability } from '@/lib/wallet'
export const dynamic = 'force-dynamic'

export default async function MemberCard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await cardAuth(id))) notFound()
  const card = await walletCard(id)
  if (!card || card.archived_at) notFound()
  const qr = await QRCode.toDataURL('fidelia:' + card.scan_token, { width: 230, margin: 2 })
  const enabled = card.shop.suspended ? { apple: false, google: false } : walletAvailability()
  const share = referralLink(card)
  return <PublicLayout><section className="panel public-panel stack">
    <div><h1>Bonjour {card.first_name}</h1><p className="muted">Présentez votre carte au comptoir pour compter votre prochain achat.</p></div>
    {card.wallet_message && <p className="toast" role="status">{card.wallet_message}</p>}
    <PassPreview name={card.shop.name} logo={card.shop.logo} color={card.shop.color} count={card.count} threshold={card.program.threshold} reward={card.program.reward} first={card.first_name} qr={qr} code={card.code} />
    {enabled.apple && <a className="btn primary" href={'/api/wallet/apple/' + id}><Apple size={17} /> Ajouter à Apple Wallet</a>}
    {enabled.google && <a className="btn outline" href={'/api/wallet/google/' + id}><CreditCard size={17} /> Ajouter à Google Wallet</a>}
    {!enabled.apple && !enabled.google && <p className="muted">L’ajout aux Wallet est indisponible pour le moment.</p>}
    {card.shop.referral_stamps > 0 && <div className="manage-item"><div><strong><Share2 size={15} /> Parrainez un proche</strong><small>Vous gagnez {card.shop.referral_stamps} tampon{card.shop.referral_stamps > 1 ? 's' : ''} à son premier achat. Partagez ce lien :</small><small className="code wrap">{share}</small></div></div>}
    {card.shop.review_url && card.count > 0 && <a className="btn outline" href={card.shop.review_url} target="_blank" rel="noreferrer"><Star size={16} /> Donner mon avis sur {card.shop.name}</a>}
    {card.partners.length > 0 && <div className="stack"><strong><Store size={15} /> Commerces partenaires</strong>{card.partners.map(item => <div className="manage-item" key={item.slug}><div><strong>{item.name}</strong><small>{item.offer ?? 'Commerce partenaire du quartier'} · sur présentation de cette carte</small></div><a className="text-btn" href={'/inscription/' + item.slug}>Leur carte</a></div>)}</div>}
    <div className="public-links"><a href={'/inscription/' + card.shop.slug + '?mode=recuperer'}>Récupérer ma carte</a><a href={'/carte/' + id + '/preferences'}>Mes préférences</a><a href={'/carte/' + id + '/donnees'}>Mes données</a></div>
  </section></PublicLayout>
}
