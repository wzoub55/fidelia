import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { PublicLayout } from '@/components/public-layout'
import { cardAuth, walletCard } from '@/lib/public'
export const dynamic = 'force-dynamic'

export default async function DataRights({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ etat?: string }> }) {
  const { id } = await params
  if (!(await cardAuth(id))) redirect('/carte/' + id)
  const card = await walletCard(id)
  if (!card || card.archived_at) notFound()
  const status = (await searchParams).etat
  return <PublicLayout><section className="panel public-panel stack"><a className="back-link" href={'/carte/' + id}><ArrowLeft size={16} /> Ma carte</a><h1>Mes données</h1>
    <p className="muted">Carte de {card.shop.name}. Pour modifier votre adresse e-mail, contactez le commerce avec votre adresse vérifiée.</p>
    {status === 'ok' && <p className="toast" role="status">Coordonnées mises à jour.</p>}
    {status === 'erreur' && <p className="form-error" role="alert">La demande n’a pas pu être enregistrée.</p>}
    <form action="/api/membre/donnees" method="post" className="stack"><input type="hidden" name="id" value={id} /><input type="hidden" name="action" value="update" />
      <div className="field-row"><label>Prénom<input name="first" defaultValue={card.first_name} required maxLength={70} autoComplete="given-name" /></label><label>Nom<input name="last" defaultValue={card.last_name} maxLength={70} autoComplete="family-name" /></label></div>
      <label>Téléphone avec indicatif (facultatif)<input name="phone" type="tel" defaultValue={card.phone} autoComplete="tel" maxLength={25} /></label>
      <p className="muted">Un changement de numéro retire votre accord pour les offres SMS.</p><button className="btn primary">Enregistrer</button>
    </form>
    <a className="btn outline" href={'/api/membre/donnees?id=' + id}>Télécharger mes données</a>
    <details><summary>Supprimer ma carte</summary><form className="stack detail-form" action="/api/membre/donnees" method="post"><input name="action" type="hidden" value="delete" /><input name="id" type="hidden" value={id} /><p className="muted">Cette action efface vos coordonnées et met fin à l’utilisation de la carte et de ses récompenses.</p><label className="check"><input name="confirm" type="checkbox" value="oui" required /> Je confirme la suppression définitive.</label><button className="btn outline">Supprimer ma carte</button></form></details>
    <a className="text-btn" href={'/carte/' + id}>Revenir à ma carte</a>
  </section></PublicLayout>
}
