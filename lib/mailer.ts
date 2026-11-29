import 'server-only'
import nodemailer, { type Transporter } from 'nodemailer'
import type { Mail } from './emails'

// Deux transports possibles : SMTP (Hostinger, OVH, Gmail…) en priorité, sinon l’API Resend.
const clean = (value?: string) => value?.trim().replace(/^["']|["']$/g, '') ?? ''
const sender = () => clean(process.env.EMAIL_FROM) || clean(process.env.MAIL_FROM)
const smtpEnabled = () => Boolean(clean(process.env.SMTP_HOST) && clean(process.env.SMTP_USER) && clean(process.env.SMTP_PASS))
const resendEnabled = () => Boolean(clean(process.env.RESEND_API_KEY))
export const mailEnabled = () => Boolean((smtpEnabled() || resendEnabled()) && (sender() || smtpEnabled()))
let transport: Transporter | undefined
function smtp() {
  const port = Number(clean(process.env.SMTP_PORT) || 465)
  return transport ??= nodemailer.createTransport({
    host: clean(process.env.SMTP_HOST), port, secure: clean(process.env.SMTP_SECURE) ? clean(process.env.SMTP_SECURE) === 'true' : port === 465,
    auth: { user: clean(process.env.SMTP_USER), pass: clean(process.env.SMTP_PASS) }, pool: true, maxConnections: 3,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
  })
}
/**
 * Envoie un e-mail (HTML + texte). `unsubscribe` est l’adresse POST de désinscription en un clic (RFC 8058).
 * Sans messagerie, en développement, le contenu est affiché dans la console du serveur.
 */
export type MailOptions = { unsubscribe?: string; replyTo?: string | null; fromName?: string }
/** Adresse d’envoi avec un nom affiché propre au commerce (« Boulangerie Martin via Rudia »). */
function fromAddress(name?: string) {
  const raw = sender() || clean(process.env.SMTP_USER)
  if (!name) return raw
  const address = /<([^>]+)>/.exec(raw)?.[1] ?? raw
  return '"' + name.replace(/["\\\r\n]/g, '').slice(0, 60) + ' via Rudia" <' + address + '>'
}
export async function sendEmail(to: string, mail: Mail, key: string, options: MailOptions | string = {}) {
  const { unsubscribe, replyTo, fromName } = typeof options === 'string' ? { unsubscribe: options } as MailOptions : options
  const headers = unsubscribe ? { 'List-Unsubscribe': '<' + unsubscribe + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined
  // En développement, les adresses fictives ne partent jamais : le contenu s’affiche dans la console.
  if (process.env.NODE_ENV !== 'production' && /\.(local|test|invalid|localhost)$|@example\.[a-z]+$/i.test(to)) {
    console.info('[Rudia] E-mail pour ' + to + ' · ' + mail.subject + '\n' + mail.text); return 'console-' + key
  }
  if (smtpEnabled()) {
    const info = await smtp().sendMail({ from: fromAddress(fromName), replyTo: replyTo || undefined, to, subject: mail.subject, text: mail.text, html: mail.html, headers: { ...headers, 'X-Fidelia-Key': key } })
    return info.messageId
  }
  if (!resendEnabled() || !sender()) {
    if (process.env.NODE_ENV !== 'production') { console.info('[Rudia] E-mail pour ' + to + ' · ' + mail.subject + '\n' + mail.text); return 'console-' + key }
    throw new Error('Messagerie non configurée.')
  }
  const reply = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + clean(process.env.RESEND_API_KEY), 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ from: fromAddress(fromName), ...(replyTo ? { reply_to: replyTo } : {}), to: [to], subject: mail.subject, text: mail.text, html: mail.html, ...(headers ? { headers } : {}) }),
    signal: AbortSignal.timeout(10000),
  })
  if (!reply.ok) throw new Error('Le prestataire e-mail a refusé la demande.')
  return (await reply.json() as { id: string }).id
}
