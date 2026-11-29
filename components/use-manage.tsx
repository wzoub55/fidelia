'use client'
import { useCallback, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { Dashboard } from '@/lib/model'
import { request, message } from './api'
export function useManage(shop?: string) {
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const call = useCallback((action: string, data?: Record<string, unknown>) => request(action, { shop, ...data }), [shop])
  async function run(work: () => Promise<void>) {
    if (lock.current) return
    lock.current = true; setFeedback(undefined); setBusy(true)
    try { await work() } catch (cause) { setFeedback({ error: true, text: message(cause) }) }
    finally { lock.current = false; setBusy(false) }
  }
  const report = (text: string) => setFeedback({ error: false, text })
  return { call, run, busy, report, setFeedback, status: feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'form-error' : 'toast'}>{feedback.error ? null : <Check size={16} />}{feedback.text}</p> }
}
export const ProBadge = ({ dashboard }: { dashboard: Dashboard }) => dashboard.plan.pro ? null : <span className="pill">Formule Pro</span>
