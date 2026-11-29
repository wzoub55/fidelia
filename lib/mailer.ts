import 'server-only'
import type { Mail } from './emails'

export const mailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM)
/**
 * Envoie un e-mail (HTML + texte). `unsubscribe` est l’adresse POST de désinscription en un clic (RFC 8058).
 * Sans messagerie, en développement, le contenu est affiché dans la console du serveur.
 */
export async function sendEmail(to: string, mail: Mail, key: string, unsubscribe?: string) {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.MAIL_FROM
  if (!apiKey || !from) {
    if (process.env.NODE_ENV !== 'production') { console.info('[Fidélia] E-mail pour ' + to + ' · ' + mail.subject + '\n' + mail.text); return 'console-' + key }
    throw new Error('Messagerie non configurée.')
  }
  const reply = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ from, to: [to], subject: mail.subject, text: mail.text, html: mail.html, ...(unsubscribe ? { headers: { 'List-Unsubscribe': '<' + unsubscribe + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}) }),
    signal: AbortSignal.timeout(10000),
  })
  if (!reply.ok) throw new Error('Le prestataire e-mail a refusé la demande.')
  return (await reply.json() as { id: string }).id
}
