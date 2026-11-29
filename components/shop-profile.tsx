'use client'
import type { FormEvent } from 'react'
import Link from 'next/link'
import type { Shop } from '@/lib/model'
import { useManage } from './use-manage'

export function ShopProfile({ shop, onRefresh, onClosed }: { shop: Shop; onRefresh: () => void; onClosed: () => void }) {
  const api = useManage(shop.id)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    void api.save('profile', async () => { await api.call('profile-save', data); onRefresh() })
  }
  function close(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const confirm = new FormData(event.currentTarget).get('confirm')
    void api.run(async () => { await api.call('shop-close', { confirm }); onClosed() })
  }
  return <div className="manage-grid">
    <section className="panel manage-panel stack"><h2>Informations du commerce</h2>{api.status}
      <form className="stack" onSubmit={submit} onChange={() => api.edited('profile')}>
        <label>Nom de l’établissement<input name="name" autoComplete="organization" minLength={2} maxLength={60} defaultValue={shop.name} required /></label>
        <label>Activité de l’établissement<input name="category" maxLength={40} defaultValue={shop.category ?? ''} /></label>
        <label>Adresse<input name="address" autoComplete="street-address" maxLength={160} defaultValue={shop.address ?? ''} /></label>
        <label>Téléphone<input name="phone" type="tel" autoComplete="tel" maxLength={30} defaultValue={shop.phone ?? ''} /></label>
        <label>Horaires<textarea name="hours" rows={3} maxLength={300} defaultValue={shop.hours ?? ''} /></label>
        <label>Site internet<input name="website" type="url" placeholder="https://…" defaultValue={shop.website ?? ''} /></label>
        <label>Identifiant Instagram<input name="instagram" maxLength={60} defaultValue={shop.instagram ?? ''} /></label>
        <label>Adresse de réponse aux e-mails<input name="contact_email" type="email" maxLength={254} defaultValue={shop.contact_email ?? ''} /></label>
        <h3>Règles de fidélité</h3>
        <PurchaseTracking defaultValue={shop.track_purchase_amounts ? 'amount' : 'passage'} key={shop.id} />
        <label>Délai minimal entre deux passages (minutes)<input name="min_interval_minutes" type="number" min={0} max={1440} defaultValue={shop.min_interval_minutes} required /></label>
        <label>Validité des tampons (mois sans visite)<input name="stamps_validity_months" type="number" min={1} max={36} defaultValue={shop.stamps_validity_months ?? ''} /></label>
        <label>Validité des cadeaux (jours après obtention)<input name="reward_validity_days" type="number" min={7} max={365} defaultValue={shop.reward_validity_days ?? ''} /></label>
        <p className="muted small">Mettez le délai à 0 ou laissez la validité vide pour désactiver la règle correspondante.</p>
        {api.saveButton('profile', 'Enregistrer le profil')}
      </form>
    </section>
    <section className="panel manage-panel stack"><h2>Données et accès</h2>
      <Link href="/suppression-compte">Demander la suppression de mon compte Rudia</Link>
      <a className="btn outline" href={'/api/export?shop=' + shop.id + '&type=clients'}>Exporter les clients (CSV)</a>
      <a className="btn outline" href={'/api/export?shop=' + shop.id + '&type=journal'}>Exporter le journal (CSV)</a>
      <details><summary>Fermer l’établissement</summary>
        <form className="stack detail-form" onSubmit={close}>
          <p>La fermeture retire les accès de l’équipe, désactive les cartes et anonymise les coordonnées des clients.</p>
          <label>Saisissez « {shop.name} »<input name="confirm" autoComplete="off" required /></label>
          <button className="btn outline" disabled={api.busy}>Fermer définitivement</button>
        </form>
      </details>
    </section>
  </div>
}

export function PurchaseTracking({ defaultValue = 'passage' }: { defaultValue?: 'passage' | 'amount' }) {
  return <label>Suivi en caisse<select name="purchase_tracking" defaultValue={defaultValue}>
    <option value="passage">Passages uniquement</option>
    <option value="amount">Passages et montants dépensés</option>
  </select><small className="muted">Chaque passage éligible crédite un tampon selon les règles du programme. Le suivi des montants ajoute une saisie facultative en caisse.</small></label>
}
