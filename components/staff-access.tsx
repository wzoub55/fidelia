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
  const [mode, setMode] = useState<'password' | 'code' | 'setup'>('password')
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
      if (mode === 'password') {
        await request('login-password', values)
        await onSignedIn()
      } else if (!email) {
        await request('login', values)
        setEmail(String(values.email).trim())
      } else {
        await request('login-code', { email, code: values.code, newPassword: mode === 'setup' ? values.newPassword : undefined })
        await onSignedIn()
      }
    } catch (error) { setFeedback(message(error)) }
    finally { setBusy(false) }
  }
  return <Modal title={email ? 'Saisir mon code' : 'Ouvrir mon espace'} onClose={onClose}>
    {(email || mode !== 'password') && <p className="muted">{email ? 'Saisissez le code à six chiffres envoyé à ' + email + '.' : mode === 'setup' ? 'Vérifiez votre adresse professionnelle par e-mail pour choisir votre mot de passe.' : 'Recevez un code de connexion sur votre adresse professionnelle.'}</p>}
    <form className="stack" onSubmit={event => void submit(event)}>
      {email
        ? <label>Code à six chiffres<input key="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus /></label>
        : <label>Adresse e-mail professionnelle<input key="email" name="email" type="email" autoComplete="username" maxLength={254} required autoFocus /></label>}
      {mode === 'password' && <label>Mot de passe<input name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>}
      {mode === 'setup' && email && <label>Nouveau mot de passe (15 caractères minimum)<input name="newPassword" type="password" autoComplete="new-password" minLength={15} maxLength={256} required /></label>}
      {feedback && <p role="alert" className="form-error">{feedback}</p>}
      <button className="btn primary" disabled={busy}>{email && mode === 'setup' ? 'Enregistrer et me connecter' : mode === 'password' || email ? 'Se connecter' : 'Recevoir un code'} <ArrowRight size={17} /></button>
      {!email && (['password','code','setup'] as const).filter(option => option !== mode).map(option => <button key={option} type="button" className="text-btn" disabled={busy} onClick={() => { setMode(option); setFeedback('') }}>{option === 'password' ? 'Utiliser mon mot de passe' : option === 'code' ? 'Me connecter avec un code' : 'Créer ou réinitialiser mon mot de passe'}</button>)}
      {email && <button type="button" className="text-btn" disabled={busy} onClick={() => { setEmail(''); setFeedback('') }}>Changer d’adresse ou demander un nouveau code</button>}
    </form>
  </Modal>
}

export function StaffWelcome({ onStart, onHelp }: { onStart: () => void; onHelp: () => void }) {
  return <section className="staff-welcome panel stack">
    <Brand />
    <h1>Créez votre programme de fidélité</h1>
    <p className="muted">Choisissez une récompense, partagez l’affiche d’inscription et validez les achats depuis votre caisse.</p>
    <ul className="staff-welcome-steps">
      <li><Ticket size={20} /> Configurez votre carte et la récompense.</li>
      <li><Store size={20} /> Affichez le QR d’inscription dans votre commerce.</li>
      <li><ScanLine size={20} /> Scannez les cartes au comptoir.</li>
    </ul>
    <button className="btn primary" onClick={onStart}>Créer mon établissement <ArrowRight size={17} /></button>
    <button className="text-btn" onClick={onHelp}><CircleHelp size={17} /> Aide</button>
  </section>
}

export function StaffHelp({ slug, support, onClose }: { slug?: string; support?: string; onClose: () => void }) {
  return <Modal title="Aide Rudia" onClose={onClose}><div className="stack">
    <details><summary>Comment inscrire mon premier client ?</summary><p className="muted">Téléchargez l’affiche depuis Programme. Le client scanne le QR, saisit son prénom et son adresse e-mail. Vous pouvez aussi créer sa carte depuis Clients ou le scanner.</p></details>
    <details><summary>Comment valider un passage ?</summary><p className="muted">Ouvrez Scanner, lisez le QR de la carte ou saisissez son code, puis validez l’achat. En cas de coupure, la caisse garde la confirmation en attente sur cet appareil pour votre compte.</p></details>
    <details><summary>Comment remettre une récompense ?</summary><p className="muted"><Gift size={16} /> Ouvrez la carte complète et choisissez « Remettre le cadeau ». Le client démarre ensuite un nouveau cycle.</p></details>
    {slug && <a className="btn outline" href={'/affiche/' + slug}>Ouvrir l’affiche d’inscription</a>}
    {support && <a className="btn outline" href={'mailto:' + support}>Contacter le support</a>}
  </div></Modal>
}
