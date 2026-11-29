'use client'
import { useState, type FormEvent } from 'react'
import { ArrowRight, CircleHelp, Gift, ScanLine, Store, Ticket } from 'lucide-react'
import { message, request } from './api'
import { Brand } from './brand'
import { Modal } from './presentation'

const zones: Record<string, string> = {
  'Europe/Paris': 'France métropolitaine',
  'Indian/Mayotte': 'Mayotte',
  'Indian/Reunion': 'La Réunion',
  'America/Martinique': 'Martinique',
  'America/Guadeloupe': 'Guadeloupe',
  'America/Cayenne': 'Guyane',
  'America/Miquelon': 'Saint-Pierre-et-Miquelon',
  'Pacific/Noumea': 'Nouvelle-Calédonie',
  'Pacific/Tahiti': 'Tahiti',
  'Pacific/Wallis': 'Wallis-et-Futuna',
  'Europe/Brussels': 'Belgique',
  'Europe/Luxembourg': 'Luxembourg',
  'Europe/Zurich': 'Suisse',
  'America/Toronto': 'Québec',
}
export function TimezoneSelect({ value = 'Europe/Paris' }: { value?: string }) {
  const all = [...new Set([...Object.keys(zones), value])]
  return <label>Fuseau horaire<select name="timezone" defaultValue={value} required>
    {all.map(zone => <option key={zone} value={zone}>{zones[zone] ?? zone.replaceAll('_', ' ')}</option>)}
  </select></label>
}

export function StaffLogin({ onClose, onSignedIn }: { onClose: () => void; onSignedIn: () => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setFeedback('')
    try {
      if (!email) {
        await request('login', values)
        setEmail(String(values.email).trim())
      } else {
        await request('login-code', { email, code: values.code })
        await onSignedIn()
      }
    } catch (error) { setFeedback(message(error)) }
    finally { setBusy(false) }
  }
  return <Modal title={email ? 'Saisir mon code' : 'Ouvrir mon espace'} onClose={onClose}>
    <p className="muted">{email ? 'Saisissez le code à six chiffres envoyé à ' + email + '.' : 'Recevez un code de connexion sur votre adresse e-mail professionnelle.'}</p>
    <form className="stack" onSubmit={event => void submit(event)}>
      {email
        ? <label>Code à six chiffres<input key="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus /></label>
        : <label>Adresse e-mail<input key="email" name="email" type="email" autoComplete="email" maxLength={254} required autoFocus /></label>}
      {feedback && <p role="alert" className="form-error">{feedback}</p>}
      <button className="btn primary" disabled={busy}>{email ? 'Se connecter' : 'Recevoir un code'} <ArrowRight size={17} /></button>
      {email && <button type="button" className="text-btn" disabled={busy} onClick={() => { setEmail(''); setFeedback('') }}>Changer d’adresse ou demander un nouveau code</button>}
    </form>
  </Modal>
}

export function StaffWelcome({ onboard, available, onStart, onHelp }: { onboard: boolean; available: boolean; onStart: () => void; onHelp: () => void }) {
  return <section className="staff-welcome panel stack">
    <Brand />
    <h1>{onboard ? 'Créez votre programme de fidélité' : 'Une carte de fidélité pour votre commerce'}</h1>
    <p className="muted">Choisissez une récompense, partagez l’affiche d’inscription et validez les achats depuis votre caisse.</p>
    <ul className="staff-welcome-steps">
      <li><Ticket size={20} /> Configurez votre carte et la récompense.</li>
      <li><Store size={20} /> Affichez le QR d’inscription dans votre commerce.</li>
      <li><ScanLine size={20} /> Scannez les cartes au comptoir.</li>
    </ul>
    <button className="btn primary" disabled={!available} onClick={onStart}>{onboard ? 'Créer mon établissement' : 'Commencer ou me connecter'} <ArrowRight size={17} /></button>
    {!available && <p className="muted">La connexion par e-mail est temporairement indisponible.</p>}
    <button className="text-btn" onClick={onHelp}><CircleHelp size={17} /> Aide</button>
  </section>
}

export function StaffHelp({ slug, support, onClose }: { slug?: string; support?: string; onClose: () => void }) {
  return <Modal title="Aide Rudia" onClose={onClose}><div className="stack">
    <details><summary>Comment inscrire mon premier client ?</summary><p className="muted">Téléchargez l’affiche depuis Programme. Le client scanne le QR, saisit son prénom et son adresse e-mail. Vous pouvez aussi créer sa carte depuis Clients ou le scanner.</p></details>
    <details><summary>Comment valider un passage ?</summary><p className="muted">Ouvrez Scanner, lisez le QR de la carte ou saisissez son code, puis validez l’achat. En cas de coupure, la caisse garde la confirmation en attente sur cet onglet.</p></details>
    <details><summary>Comment remettre une récompense ?</summary><p className="muted"><Gift size={16} /> Ouvrez la carte complète et choisissez « Remettre le cadeau ». Le client démarre ensuite un nouveau cycle.</p></details>
    {slug && <a className="btn outline" href={'/affiche/' + slug}>Ouvrir l’affiche d’inscription</a>}
    {support && <a className="btn outline" href={'mailto:' + support}>Contacter le support</a>}
  </div></Modal>
}
