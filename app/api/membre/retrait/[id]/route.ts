import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { configured, row, rpc } from '@/lib/db'
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!configured() || !z.string().uuid().safeParse(id).success) return new Response(null, { status: 404 })
  try {
    const delivery = await row<{ card_id: string; channel: string }>('select card_id,channel from fidelia.deliveries where id=$1', [id])
    if (delivery) await rpc('fidelia_unsubscribe', { p_card: delivery.card_id, p_channel: delivery.channel })
  } catch { return new Response(null, { status: 500 }) }
  return NextResponse.redirect(new URL('/retrait/' + id + '?ok=1', request.url), 303)
}
