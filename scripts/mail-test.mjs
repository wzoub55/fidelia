// Envoie un e-mail de test via le SMTP configuré. Par défaut à la boîte SMTP elle-même.
// npm run mail:test -- [destinataire]
import nodemailer from 'nodemailer'
import { required } from './config.mjs'

try {
  const port = Number(process.env.SMTP_PORT ?? 465)
  const user = required('SMTP_USER')
  const transport = nodemailer.createTransport({ host: required('SMTP_HOST'), port, secure: (process.env.SMTP_SECURE ?? '').replace(/["']/g, '') ? process.env.SMTP_SECURE.replace(/["']/g, '') === 'true' : port === 465, auth: { user, pass: required('SMTP_PASS') }, connectionTimeout: 10000 })
  await transport.verify()
  const to = process.argv[2] ?? user
  const info = await transport.sendMail({ from: process.env.EMAIL_FROM?.replace(/^["']|["']$/g, '') || user, to, subject: 'Fidélia · test d’envoi SMTP', text: 'Le serveur SMTP est correctement configuré pour Fidélia.', html: '<p>Le serveur SMTP est correctement configuré pour <strong>Fidélia</strong>.</p>' })
  console.log('Connexion SMTP validée. E-mail de test accepté pour ' + to + ' (' + info.response + ').')
} catch (error) { console.error('SMTP : ' + error.message); process.exitCode = 1 }
