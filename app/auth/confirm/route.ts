import { NextRequest, NextResponse } from 'next/server'
import { configured } from '@/lib/db'
import { consumeLogin, sessionCookie, sessionOptions, sessionToken } from '@/lib/auth'

export async function POST(request: NextRequest) {
  const expired = () => NextResponse.redirect(new URL('/?auth=expired', request.url), 303)
  if (!configured() || request.headers.get('sec-fetch-site') === 'cross-site') return expired()
  const token = (await request.formData().catch(() => null))?.get('token')
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return expired()
  const user = await consumeLogin(token)
  if (!user) return expired()
  const response = NextResponse.redirect(new URL('/', request.url), 303)
  response.cookies.set(sessionCookie, await sessionToken(user), sessionOptions(!['localhost', '127.0.0.1'].includes(request.nextUrl.hostname)))
  return response
}
