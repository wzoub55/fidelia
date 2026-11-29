'use client'
import { useState } from 'react'
import { Copy, MessageCircle, Share2 } from 'lucide-react'

/** Partage du lien de parrainage : partage natif du téléphone, WhatsApp ou copie. */
export function ShareLink({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false)
  async function share() {
    if (navigator.share) { try { await navigator.share({ text, url }); return } catch { /* partage annulé */ } }
    await copy()
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { window.prompt('Copiez ce lien :', url) }
  }
  return <div className="stack">
    <button type="button" className="btn primary" onClick={() => void share()}><Share2 size={16} /> Partager mon lien</button>
    <div className="field-row"><a className="btn outline" href={'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url)} target="_blank" rel="noreferrer"><MessageCircle size={16} /> WhatsApp</a>
      <button type="button" className="btn outline" onClick={() => void copy()}><Copy size={16} /> {copied ? 'Lien copié' : 'Copier'}</button></div>
  </div>
}
