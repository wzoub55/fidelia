'use client'
import { UserPlus } from 'lucide-react'
import type { FormEvent } from 'react'
import type { Card } from '@/lib/model'

export const memberPageSize = 50
export const hasEmail = (email: string) => !email.endsWith('@sans-email.invalid')
export function MemberForm({ card, busy, emailEnabled, onSubmit }: { card?: Card; busy: boolean; emailEnabled: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <form className="stack" onSubmit={onSubmit}>
    <div className="field-row">
      <label>Prénom<input name="first" defaultValue={card?.first_name} maxLength={70} required /></label>
      <label>Nom<input name="last" defaultValue={card?.last_name} maxLength={70} /></label>
    </div>
    {(emailEnabled || card) && <label>Adresse e-mail<input name="email" type="email" defaultValue={card && hasEmail(card.email) ? card.email : ''} maxLength={254} /></label>}
    <label>Téléphone avec indicatif<input name="phone" type="tel" defaultValue={card?.phone} maxLength={25} placeholder="+33…" /></label>
    <button className="btn primary" disabled={busy}>{card ? 'Enregistrer les coordonnées' : 'Créer la carte'} <UserPlus size={16} /></button>
  </form>
}
