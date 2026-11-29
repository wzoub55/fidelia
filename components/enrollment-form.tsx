'use client'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'

export function EnrollmentForm({ children }: { children: ReactNode }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submitting = useRef(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    const form = event.currentTarget
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const response = await fetch(form.action, {
        method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' },
      })
      if (!response.ok) throw new Error()
      const result = await response.json()
      const url = new URL(result.location, window.location.origin)
      if (url.origin !== window.location.origin) throw new Error()
      const reason = url.searchParams.get('error')
      if (!reason) { window.location.assign(url.href); return }
      const messages: Record<string, string> = {
        fields: 'Vérifiez le téléphone avec son indicatif international et renseignez ensemble le jour et le mois de naissance.',
        busy: 'Votre demande a été différée. Réessayez dans quelques minutes ou demandez de l’aide au comptoir.',
        full: 'Les inscriptions sont fermées pour le moment. Contactez le commerce.',
        service: 'Le service est momentanément indisponible. Vos champs sont conservés sur cette page.',
      }
      setError(messages[reason] ?? messages.service)
    } catch { setError('Confirmation indisponible. Si votre carte existe déjà, utilisez « J’ai déjà une carte » pour la retrouver.') }
    finally { submitting.current = false; setBusy(false) }
  }
  return <form method="post" action="/api/membre/demande" onSubmit={submit} className="stack enroll-form" aria-busy={busy}>
    {children}{busy && <p role="status">Demande en cours…</p>}{error && <p role="alert" className="form-error">{error}</p>}
  </form>
}
