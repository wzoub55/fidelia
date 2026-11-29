import { EnrollmentForm } from '@/components/enrollment-form'
import { cardInk } from '@/lib/card-contrast'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import type { CSSProperties } from 'react'
import { cache } from 'react'
import type { Metadata, Viewport } from 'next'
import { ChevronRight, Gift, KeyRound, ShieldCheck, Sparkles, Store } from 'lucide-react'
import { enrollmentFull, publicShop } from '@/lib/public'
import { origin } from '@/lib/db'
import { features } from '@/lib/features'
import { PublicLayout } from '@/components/public-layout'
export const dynamic = 'force-dynamic'

const enrollmentShop = cache(publicShop)

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const shop = await enrollmentShop((await params).slug)
  const title = shop ? 'Carte de fidélité · ' + shop.name : 'Carte de fidélité'
  const description = shop ? 'Créez votre carte de fidélité chez ' + shop.name + '.' : 'Créez votre carte de fidélité.'
  return { title, description, manifest: null, icons: shop?.logo ? { icon: shop.logo, apple: shop.logo } : [], openGraph: { title, description, images: shop?.logo ? [new URL(shop.logo, origin())] : [] } }
}

export async function generateViewport({ params }: { params: Promise<{ slug: string }> }): Promise<Viewport> {
  const shop = await enrollmentShop((await params).slug)
  return { themeColor: shop?.color ?? '#fafafa', width: 'device-width', initialScale: 1 }
}

const months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
export default async function Enroll({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ mode?: string; error?: string; parrain?: string; expire?: string; voisin?: string }> }) {
  const { slug } = await params
  const { mode, error, parrain, expire, voisin } = await searchParams
  const shop = await enrollmentShop(slug)
  if (!shop) notFound()
  const flags = await features()
  const recover = mode === 'recuperer'
  const full = !recover && await enrollmentFull(shop.id)
  const ref = parrain && /^[a-z0-9]{8}$/.test(parrain) ? parrain : ''
  const { threshold, purchase, reward } = shop.program
  return <PublicLayout shopColor={shop.color}><section className="panel public-panel enroll">
    <div className="shop-hero" style={{ '--card-ink': cardInk(shop.color), '--card-color': shop.color } as CSSProperties}>
      <div className="shop-hero-brand">{shop.logo ? <Image unoptimized src={shop.logo} alt="" width="44" height="44" /> : <span><Store size={22} /></span>}<strong>{shop.name}</strong></div>
      {recover ? <><h1>Retrouver ma carte</h1><p>Recevez un lien temporaire par e-mail pour ouvrir votre carte sur ce téléphone.</p></>
        : <><p className="hero-kicker">Carte de fidélité</p><h1>{reward}</h1><p>après {threshold} {threshold > 1 ? 'achats payés' : 'achat payé'} · {purchase.toLowerCase()}</p></>}
      {!recover && (shop.welcome_stamps > 0 || ref) && <div className="hero-badges">{shop.welcome_stamps > 0 && <span><Sparkles size={14} /> {shop.welcome_stamps} tampon{shop.welcome_stamps > 1 ? 's' : ''} offert{shop.welcome_stamps > 1 ? 's' : ''} à l’inscription</span>}{ref && <span><Gift size={14} /> Invitation d’un proche</span>}</div>}
    </div>
    {expire && recover && <p className="toast" role="status">Pour protéger votre carte, son accès sur cet appareil a expiré. Recevez un nouveau lien par e-mail.</p>}
    {error && <p className="form-error" role="alert">{error === 'service' ? 'Le service est momentanément indisponible.' : error === 'busy' ? 'Votre demande n’a pas été traitée. Réessayez dans quelques minutes ou demandez de l’aide au comptoir.' : error === 'full' ? 'Ce commerce n’accepte plus de nouvelles cartes pour le moment. Demandez-lui au comptoir.' : 'Vérifiez les champs du formulaire. Le téléphone est requis pour accepter les SMS.'}</p>}
    {full ? <p role="status">Ce commerce a atteint sa limite de 50 cartes actives. Les inscriptions sont suspendues. Si vous avez déjà une carte, vous pouvez continuer à l’utiliser.</p> : recover && !flags.email ? <p className="muted">La récupération par e-mail est indisponible. Contactez le commerce.</p> : <EnrollmentForm>
      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="mode" value={recover ? 'recover' : 'enroll'} /><input type="hidden" name="voisin" value={voisin && /^[a-z0-9-]{2,80}$/.test(voisin) ? voisin : ''} /><input type="hidden" name="ref" value={ref} /><input type="hidden" name="t" value={Date.now()} />
      <label className="hp" aria-hidden="true">Site web<input name="website" tabIndex={-1} autoComplete="off" /></label>
      {!recover && <label>Prénom<input name="first" autoComplete="given-name" maxLength={70} required enterKeyHint="next" /></label>}
      <label>Adresse e-mail<input type="email" name="email" autoComplete="email" inputMode="email" maxLength={254} required enterKeyHint={recover ? 'send' : 'next'} /></label>
      {!recover && <>
        <details className="section"><summary>Nom, téléphone, anniversaire <small className="muted">facultatif</small></summary><div className="stack">
          <label>Nom<input name="last" autoComplete="family-name" maxLength={70} /></label>
          <label>Téléphone<input type="tel" name="phone" autoComplete="tel" inputMode="tel" placeholder="+33 6 12 34 56 78" maxLength={25} /></label>
          <div className="field-row"><label>Jour<select name="day" defaultValue=""><option value="">—</option>{Array.from({ length: 31 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}</select></label>
            <label>Mois d’anniversaire<select name="month" defaultValue=""><option value="">—</option>{months.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}</select></label></div>
          {shop.birthday_active && shop.birthday_stamps > 0 && <small className="muted">Le jour J, {shop.birthday_stamps} tampon{shop.birthday_stamps > 1 ? 's' : ''} offert{shop.birthday_stamps > 1 ? 's' : ''}, dans la limite des places restantes sur votre carte. L’année n’est pas demandée.</small>}
        </div></details>
        <div className="switch-list">
          {flags.email && <label className="switch-row"><span><strong>Offres par e-mail</strong><small>Promotions et nouveautés de {shop.name}</small></span><input type="checkbox" name="offersEmail" role="switch" /></label>}
          {flags.sms && <label className="switch-row"><span><strong>Offres par SMS</strong><small>Téléphone requis</small></span><input type="checkbox" name="offersSms" role="switch" /></label>}
        </div>
        <p className="fine-print"><ShieldCheck size={14} /><span>Vos coordonnées servent à gérer et retrouver votre carte. {voisin && "Le commerce mesure les inscriptions et premiers achats issus de ses partenaires. "} Une fois la carte dans votre Wallet, {shop.name} peut y afficher un message (au plus un par jour), désactivable dans « Mes préférences ». <a href={'/confidentialite/' + slug}>En savoir plus</a></span></p>
      </>}
      <div className="sticky-cta"><button className="btn primary">{recover ? 'Recevoir un lien' : 'Créer ma carte'}</button></div>
    </EnrollmentForm>}
    <nav className="link-list" aria-label="Autres actions">
      {(recover || flags.email) && <a href={'/inscription/' + slug + (recover ? '' : '?mode=recuperer')}>{recover ? <><Sparkles size={17} /> Créer une carte</> : <><KeyRound size={17} /> J’ai déjà une carte</>}<ChevronRight size={16} /></a>}
      <a href={'/quartier/' + slug}><Store size={17} /> Commerces partenaires<ChevronRight size={16} /></a>
    </nav>
  </section></PublicLayout>
}
