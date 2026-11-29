import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { headers } from 'next/headers'
import QRCode from 'qrcode'
import { Apple, AtSign, Bell, ChevronRight, Clock3, CreditCard, Globe, MailCheck, MapPin, Phone, Share2, ShieldCheck, Smartphone, Star, Store } from 'lucide-react'
import { PublicLayout, PassPreview } from '@/components/public-layout'
import { ShareLink } from '@/components/share'
import { cardAuth, walletCard } from '@/lib/public'
import { referralLink, walletAvailability } from '@/lib/wallet'
export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: 'Ma carte Rudia', manifest: '/carte/' + (await params).id + '/manifest.webmanifest' }
}

const recent = (at: string | null, days: number) => Boolean(at && Date.now() - new Date(at).getTime() < days * 86400000)
export default async function MemberCard({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ bienvenue?: string; verifie?: string; courriel?: string }> }) {
  const { id } = await params
  const { bienvenue, verifie, courriel } = await searchParams
  const card = await walletCard(id)
  if (!card || card.archived_at) notFound()
  // Accès expiré ou autre appareil : on propose de recevoir un lien plutôt qu’une page introuvable.
  if (!(await cardAuth(id))) redirect('/inscription/' + card.shop.slug + '?mode=recuperer&expire=1')
  const qr = await QRCode.toDataURL('rudia:' + card.scan_token, { width: 230, margin: 2 })
  const enabled = card.shop.suspended ? { apple: false, googlePublic: false } : walletAvailability()
  // Un seul bouton Wallet selon l’appareil ; les deux sur ordinateur.
  const agent = (await headers()).get('user-agent') ?? ''
  const device = /iPhone|iPad|iPod/i.test(agent) ? 'apple' : /Android/i.test(agent) ? 'google' : 'both'
  const apple = enabled.apple && device !== 'google'
  const google = enabled.googlePublic && device !== 'apple'
  const share = referralLink(card)
  return <PublicLayout shopColor={card.shop.color}><section className="panel public-panel stack">
    <div><h1>{bienvenue ? 'Bienvenue ' : 'Bonjour '}{card.first_name}</h1><p className="muted">{bienvenue ? 'Votre carte est prête. Ajoutez-la à votre téléphone puis présentez-la au comptoir.' : 'Présentez votre carte au comptoir pour compter votre prochain achat.'}</p></div>
    {verifie && <p className="toast" role="status"><MailCheck size={16} />Adresse e-mail confirmée.</p>}
    {!card.email_verified_at && courriel === "indisponible" && <p role="status">Votre carte fonctionne. L’e-mail de confirmation n’a pas pu être envoyé. Réessayez depuis « Ouvrir sur un autre téléphone ».</p>}
    {!card.email_verified_at && courriel !== "indisponible" && !verifie && <p className="muted"><MailCheck size={14} /> Confirmez votre adresse avec le lien reçu par e-mail. En cas de difficulté, utilisez « Ouvrir sur un autre téléphone » ou demandez de l’aide au commerce.</p>}
    {card.wallet_message && recent(card.wallet_message_at, 7) && <p className="toast" role="status">{card.wallet_message}</p>}
    {card.count === card.program.threshold && <p>Votre cadeau est disponible. Les prochains tampons pourront être crédités après sa remise.</p>}
    <PassPreview name={card.shop.name} logo={card.shop.logo ? '/api/wallet/image/' + card.shop_id + '/logo' : null} color={card.shop.color} count={card.count} threshold={card.program.threshold} reward={card.program.reward} first={card.first_name} qr={qr} code={card.code} />
    <a className="btn outline" href={'/carte/' + id}>Actualiser ma carte</a>
    {apple && <a className="btn primary" href={'/api/wallet/apple/' + id}><Apple size={17} /> Ajouter à Apple Wallet</a>}
    {google && <a className={apple ? 'btn outline' : 'btn primary'} href={'/api/wallet/google/' + id}><CreditCard size={17} /> Ajouter à Google Wallet</a>}
    {!apple && !google && <p className="muted">{device === 'google' && !card.shop.suspended && <strong>Google Wallet arrive bientôt. </strong>}Présentez le QR de cette carte web au comptoir. Ajoutez un raccourci sur votre écran d’accueil pour la retrouver.</p>}
    {card.shop.referral_stamps > 0 && <div className="campaign-preview stack"><strong><Share2 size={15} /> Parrainez un proche</strong><small className="muted">Vous gagnez {card.shop.referral_stamps} tampon{card.shop.referral_stamps > 1 ? 's' : ''} à son premier achat chez {card.shop.name}, dans la limite des places restantes. Une carte pleine ne reçoit aucun bonus.</small><ShareLink url={share} text={'Je te recommande ' + card.shop.name + ' : inscris-toi avec mon lien pour ta carte de fidélité.'} /></div>}
    {card.shop.review_url && card.count > 0 && <a className="btn outline" href={card.shop.review_url} target="_blank" rel="noreferrer"><Star size={16} /> Donner mon avis sur {card.shop.name}</a>}
    {card.partners.length > 0 && <div className="stack"><strong><Store size={15} /> Commerces partenaires</strong>{card.partners.map(item => <div className="manage-item" key={item.slug}><div><strong>{item.name}</strong><small>{item.offer ?? 'Commerce partenaire du quartier'} · sur présentation de cette carte</small></div><a className="text-btn" href={'/inscription/' + item.slug + '?voisin=' + encodeURIComponent(card.shop.slug)}>Leur carte</a></div>)}</div>}
    {(card.shop.stamps_validity_months || card.shop.reward_validity_days) && <p className="fine-print"><Clock3 size={14} /><span>{card.shop.stamps_validity_months ? 'Vos tampons restent valables ' + card.shop.stamps_validity_months + ' mois après votre dernière visite. ' : ''}{card.shop.reward_validity_days ? 'Un cadeau obtenu est à utiliser dans les ' + card.shop.reward_validity_days + ' jours.' : ''}</span></p>}
    {(card.shop.address || card.shop.phone || card.shop.hours || card.shop.website || card.shop.instagram) && <nav className="link-list" aria-label={'Contacter ' + card.shop.name}>
      {card.shop.address && <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(card.shop.name + ' ' + card.shop.address)} target="_blank" rel="noreferrer"><MapPin size={17} /> {card.shop.address}<ChevronRight size={16} /></a>}
      {card.shop.phone && <a href={'tel:' + card.shop.phone.replace(/\s/g, '')}><Phone size={17} /> {card.shop.phone}<ChevronRight size={16} /></a>}
      {card.shop.hours && <span className="link-static"><Clock3 size={17} /> {card.shop.hours}</span>}
      {card.shop.website && <a href={card.shop.website} target="_blank" rel="noreferrer"><Globe size={17} /> Site internet<ChevronRight size={16} /></a>}
      {card.shop.instagram && <a href={'https://instagram.com/' + encodeURIComponent(card.shop.instagram)} target="_blank" rel="noreferrer"><AtSign size={17} /> @{card.shop.instagram}<ChevronRight size={16} /></a>}
    </nav>}
    {!apple && !google && <details className="fine-print stack"><summary><Smartphone size={14} /> Ajouter ma carte à l’écran d’accueil</summary><p>{device === 'apple' ? 'Dans Safari, ouvrez Partager, puis « Sur l’écran d’accueil ».' : 'Ouvrez le menu du navigateur, puis « Installer » ou « Ajouter à l’écran d’accueil ». Sur iPhone, utilisez le menu Partager de Safari.'}</p></details>}
    <nav className="link-list" aria-label="Ma carte"><a href={'/carte/' + id + '/preferences'}><Bell size={17} /> Notifications et offres<ChevronRight size={16} /></a><a href={'/inscription/' + card.shop.slug + '?mode=recuperer'}><Smartphone size={17} /> Ouvrir sur un autre téléphone<ChevronRight size={16} /></a><a href={'/carte/' + id + '/donnees'}><ShieldCheck size={17} /> Mes données<ChevronRight size={16} /></a></nav>
  </section></PublicLayout>
}
