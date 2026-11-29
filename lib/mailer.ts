import 'server-only'

export async function sendEmail(to: string, subject: string, text: string, key: string, unsubscribe?: string) {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.MAIL_FROM
  if (!apiKey || !from) throw new Error('Messagerie non configurée.')
  const reply = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ from, to: [to], subject, text, ...(unsubscribe ? { headers: { 'List-Unsubscribe': '<' + unsubscribe + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}) }),
    signal: AbortSignal.timeout(10000),
  })
  if (!reply.ok) throw new Error('Le prestataire e-mail a refusé la demande.')
  return (await reply.json() as { id: string }).id
}
