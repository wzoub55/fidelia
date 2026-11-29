import { notFound } from 'next/navigation'
import { Gift, Sparkles } from 'lucide-react'
import { publicShop, rule } from '@/lib/public'
import { PublicLayout } from '@/components/public-layout'
export const dynamic = 'force-dynamic'

const months = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
export default async function Enroll({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ mode?: string; error?: string; parrain?: string; expire?: string }> }) {
  const { slug } = await params
  const { mode, error, parrain, expire } = await searchParams
  const shop = await publicShop(slug)
  if (!shop) notFound()
  const recover = mode === 'recuperer'
  const ref = parrain && /^[a-z0-9]{8}$/.test(parrain) ? parrain : ''
  return <PublicLayout><section className="panel public-panel">
    <div className="feature-icon purple">{shop.logo ? <img width="37" height="37" style={{ borderRadius: 9, objectFit: 'cover' }} src={shop.logo} alt="" /> : <Gift size={22} />}</div>
    <p className="muted" style={{ marginTop: 10 }}>{shop.name}</p><h1>{recover ? 'Retrouver ma carte' : 'Votre carte fidélité'}</h1><p className="muted">{recover ? 'Recevez un lien temporaire pour retrouver votre carte.' : rule(shop.program)}</p>
    {!recover && (shop.welcome_stamps > 0 || ref) && <p className="toast" role="status"><Sparkles size={16} />{shop.welcome_stamps > 0 ? shop.welcome_stamps + ' tampon' + (shop.welcome_stamps > 1 ? 's offerts' : ' offert') + ' dès votre inscription.' : ''}{ref ? ' Un proche vous a parrainé : il sera récompensé à votre premier achat.' : ''}</p>}
    {expire && recover && <p className="toast" role="status">Pour protéger votre carte, son accès sur cet appareil a expiré. Recevez un nouveau lien par e-mail.</p>}
    {error && <p className="form-error" role="alert">{error === 'service' ? 'Le service est momentanément indisponible.' : error === 'busy' ? 'Beaucoup d’inscriptions en ce moment. Réessayez dans quelques minutes.' : 'Vérifiez les champs du formulaire. Le téléphone est requis pour accepter les SMS.'}</p>}
    <form className="stack" method="post" action="/api/membre/demande">
      <input type="hidden" name="slug" value={slug} /><input type="hidden" name="mode" value={recover ? 'recover' : 'enroll'} /><input type="hidden" name="ref" value={ref} /><input type="hidden" name="t" value={Date.now()} />
      <label className="hp" aria-hidden="true">Site web<input name="website" tabIndex={-1} autoComplete="off" /></label>
      {!recover && <label>Prénom<input name="first" autoComplete="given-name" maxLength={70} required /></label>}
      <label>Adresse e-mail<input type="email" name="email" autoComplete="email" maxLength={254} required /></label>
      {!recover && <>
        <details><summary>Ajouter mon nom, mon téléphone ou mon anniversaire (facultatif)</summary><div className="stack detail-form">
          <label>Nom<input name="last" autoComplete="family-name" maxLength={70} /></label>
          <label>Téléphone avec indicatif<input type="tel" name="phone" autoComplete="tel" placeholder="+33 6 12 34 56 78" maxLength={25} /></label>
          <div className="field-row"><label>Jour d’anniversaire<select name="day" defaultValue=""><option value="">—</option>{Array.from({ length: 31 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}</select></label>
            <label>Mois<select name="month" defaultValue=""><option value="">—</option>{months.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}</select></label></div>
          {shop.birthday_stamps > 0 && <p className="muted">Votre anniversaire vous fait gagner {shop.birthday_stamps} tampon{shop.birthday_stamps > 1 ? 's' : ''}. L’année n’est pas demandée.</p>}
        </div></details>
        <p className="muted">Vos coordonnées servent à créer et retrouver votre carte. Une fois la carte ajoutée à votre Wallet, {shop.name} peut y afficher des messages (au plus un par jour) ; vous pouvez les désactiver à tout moment dans « Mes préférences ». Les offres par e-mail et SMS sont facultatives.</p>
        <label className="check"><input type="checkbox" name="offersEmail" /> J’accepte de recevoir les offres de {shop.name} par e-mail.</label>
        <label className="check"><input type="checkbox" name="offersSms" /> J’accepte de recevoir les offres de {shop.name} par SMS (téléphone requis).</label>
      </>}
      <button className="btn primary">{recover ? 'Recevoir un lien' : 'Créer ma carte'}</button>
    </form><div className="public-links"><a href={'/inscription/' + slug + (recover ? '' : '?mode=recuperer')}>{recover ? 'Créer une carte' : 'J’ai déjà une carte'}</a><a href={'/quartier/' + slug}>Commerces partenaires</a><a href={'/confidentialite/' + slug}>Confidentialité</a></div>
  </section></PublicLayout>
}
