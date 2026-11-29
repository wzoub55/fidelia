'use client'
import { useCallback, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { Dashboard } from '@/lib/model'
import { request, message } from './api'
export function useManage(shop?: string) {
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const revisions = useRef<Record<string, number>>({})
  const [saveState, setSaveState] = useState<{ key: string; phase: 'saving' | 'saved' | 'error'; error?: string }>()
  const edited = useCallback((key: string) => {
    revisions.current[key] = (revisions.current[key] ?? 0) + 1
    setSaveState(current => current?.key === key && current.phase === 'saved' ? undefined : current)
  }, [])
  function save(key: string, work: () => Promise<void>) {
    return run(async () => {
      const revision = revisions.current[key]
      setSaveState({ key, phase: 'saving' })
      try {
        await work()
        setSaveState(revision === revisions.current[key] ? { key, phase: 'saved' } : undefined)
      } catch (cause) {
        setSaveState({ key, phase: 'error', error: message(cause) })
      }
    })
  }
  function saveButton(key: string, label: string, disabled = false, variant = 'primary') {
    const state = saveState?.key === key ? saveState : undefined
    const caption = state?.phase === 'saving' ? 'Enregistrement…' : state?.phase === 'saved' ? '✓ Enregistré' : state?.phase === 'error' ? 'Réessayer' : label
    return <div className="save-action"><button type="submit" className={'btn save-button ' + variant} disabled={busy || disabled}>
      <span aria-hidden="true" className="save-sizer">{label}</span><span aria-hidden="true" className="save-sizer">Enregistrement…</span><span>{caption}</span>
    </button><span className="save-announcement" role="status">{state?.phase === 'saved' ? label + ' : modifications enregistrées.' : ''}</span>
      {state?.phase === 'error' && <p role="alert" className="form-error">{state.error}</p>}</div>
  }
  const call = useCallback((action: string, data?: Record<string, unknown>) => request(action, { shop, ...data }), [shop])
  async function run(work: () => Promise<void>) {
    if (lock.current) return
    lock.current = true; setFeedback(undefined); setBusy(true)
    try { await work() } catch (cause) { setFeedback({ error: true, text: message(cause) }) }
    finally { lock.current = false; setBusy(false) }
  }
  const report = (text: string) => setFeedback({ error: false, text })
  return { call, run, save, edited, saveButton, busy, report, setFeedback, status: feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'form-error' : 'toast'}>{feedback.error ? null : <Check size={16} />}{feedback.text}</p> }
}
export const ProBadge = ({ dashboard }: { dashboard: Dashboard }) => dashboard.plan.pro ? null : <span className="pill">Formule Pro</span>
