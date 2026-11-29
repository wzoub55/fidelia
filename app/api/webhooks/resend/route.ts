import { Webhook } from 'svix'
import { configured } from '@/lib/db'
import { deliveryStatus } from '@/lib/campaigns'

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET
  if (!configured() || !secret) return new Response(null, { status: 503 })
  let event: { type: string; data?: { email_id?: string } }
  try {
    const payload = await request.text()
    new Webhook(secret).verify(payload, { 'svix-id': request.headers.get('svix-id') ?? '', 'svix-timestamp': request.headers.get('svix-timestamp') ?? '', 'svix-signature': request.headers.get('svix-signature') ?? '' })
    event = JSON.parse(payload) as typeof event
  } catch { return new Response(null, { status: 400 }) }
  if (!event.data?.email_id) return new Response(null, { status: 204 })
  try {
    if (event.type === 'email.delivered') await deliveryStatus(null, event.data.email_id, 'delivered')
    else if (['email.bounced','email.complained','email.suppressed'].includes(event.type)) await deliveryStatus(null, event.data.email_id, 'failed', { exclusion: event.type })
    else if (event.type === 'email.failed') await deliveryStatus(null, event.data.email_id, 'failed')
    return new Response(null, { status: 204 })
  } catch { return new Response(null, { status: 500 }) }
}
