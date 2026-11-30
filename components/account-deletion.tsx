'use client'
import { useState } from 'react'
import { message, request } from './api'
import { StaffLogin } from './staff-access'

export function AccountDeletionForm({ email }: { email?: string }) {
  const [login, setLogin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  if (!email) return <><button className="btn primary" onClick={() => setLogin(true)}>Me connecter pour demander la suppression</button>
    {login && <StaffLogin onClose={() => setLogin(false)} onSignedIn={async () => { location.reload() }} />}</>
  if (sent) return <p role="status">Votre demande a été transmise à YUKY. Vous recevrez une confirmation à {email} lorsque la suppression sera terminée.</p>
  return <form className="stack" onSubmit={async event => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try { await request('account-erasure', { confirm: true }); setSent(true) }
    catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }}>
    <label className="check"><input type="checkbox" required />Je demande la suppression définitive de mon compte {email} et de ses données personnelles associées.</label>
    <button className="btn primary" disabled={busy}>{busy ? 'Envoi en cours…' : 'Confirmer ma demande de suppression'}</button>
    {error && <p role="alert">{error}</p>}
  </form>
}
