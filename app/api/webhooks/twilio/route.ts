import twilio from 'twilio'
import { z } from 'zod'
import { configured, origin, rows, rpc } from '@/lib/db'
import { reconcileSms } from '@/lib/campaigns'

export async function POST(request: Request) {
  const secret = process.env.TWILIO_AUTH_TOKEN
  if (!secret || !configured()) return new Response(null, { status: 503 })
  const url = new URL(request.url)
  const params = Object.fromEntries(new URLSearchParams(await request.text()))
  if (!twilio.validateRequest(secret, request.headers.get('x-twilio-signature') ?? '', origin() + url.pathname + url.search, params)) return new Response(null, { status: 403 })
  const id = z.string().uuid().safeParse(url.searchParams.get('id'))
  try {
    if (id.success && /^SM[a-f0-9]{32}$/i.test(params.MessageSid ?? '')) await reconcileSms(id.data, params.MessageSid)
    else if (/^(STOP|ARRET|ARRÊT|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT)$/i.test((params.Body ?? '').trim()) || params.OptOutType === 'STOP') {
      const cards = await rows<{ id: string }>("select id from fidelia.cards where phone=$1 and phone<>'' limit 1000", [params.From ?? ''])
      await Promise.all(cards.map(card => rpc('fidelia_unsubscribe', { p_card: card.id, p_channel: 'sms' })))
      return new Response('<Response/>', { headers: { 'Content-Type': 'text/xml' } })
    }
    return new Response(null, { status: 204 })
  } catch { return new Response(null, { status: 500 }) }
}
