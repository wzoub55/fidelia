import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { cardAuth } from '@/lib/public'
import { rpc } from '@/lib/db'
export async function POST(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
  const form = await request.formData().catch(() => null)
  const result = z.object({ id: z.string().uuid(), channel: z.enum(['email', 'sms', 'wallet']) }).safeParse({ id: form?.get('id'), channel: form?.get('channel') })
  if (!result.success || !(await cardAuth(result.data.id))) return new Response(null, { status: 401 })
  try {
    if (result.data.channel === 'wallet') await rpc('fidelia_wallet_optout', { p_card: result.data.id })
    else await rpc('fidelia_unsubscribe', { p_card: result.data.id, p_channel: result.data.channel })
  } catch { return new Response(null, { status: 500 }) }
  return NextResponse.redirect(new URL('/carte/' + result.data.id + '/preferences', request.url), 303)
}
