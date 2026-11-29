import { configured } from '@/lib/db'
import { applyStripe, stripeClient } from '@/lib/billing'
export async function POST(request: Request) {
  if (!configured() || !process.env.STRIPE_WEBHOOK_SECRET || !process.env.STRIPE_SECRET_KEY) return new Response(null, { status: 503 })
  const stripe = stripeClient()
  let event
  try { event = stripe.webhooks.constructEvent(await request.text(), request.headers.get('stripe-signature') ?? '', process.env.STRIPE_WEBHOOK_SECRET) }
  catch { return new Response(null, { status: 400 }) }
  try { await applyStripe(stripe, event); return new Response(null, { status: 204 }) }
  catch { return new Response(null, { status: 500 }) }
}
