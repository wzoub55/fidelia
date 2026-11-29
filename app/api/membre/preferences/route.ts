import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { cardAuth } from '@/lib/public'
import { features } from '@/lib/features'
import { rpc } from '@/lib/db'
export async function POST(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
  const form = await request.formData().catch(() => null)
  const result = z.object({ id: z.string().uuid(), channel: z.enum(['email', 'sms', 'wallet']), enable: z.boolean() }).safeParse({ id: form?.get('id'), channel: form?.get('channel'), enable: form?.get('enable') === '1' })
  if (!result.success || !(await cardAuth(result.data.id))) return new Response(null, { status: 401 })
  const back = (state: string) => NextResponse.redirect(new URL('/carte/' + result.data.id + '/preferences?etat=' + state, request.url), 303)
  try {
    const { id, channel, enable } = result.data
    const flags = enable ? await features() : undefined
    if (flags && !(channel === 'wallet' ? flags.apple || flags.google : flags[channel])) return back('erreur')
    if (enable) await rpc('fidelia_resubscribe', { p_card: id, p_channel: channel })
    else if (channel === 'wallet') await rpc('fidelia_wallet_optout', { p_card: id })
    else await rpc('fidelia_unsubscribe', { p_card: id, p_channel: channel })
    return back('ok')
  } catch (error) { return back(error instanceof Error && error.message.startsWith('Vérifiez') ? 'telephone' : 'erreur') }
}
