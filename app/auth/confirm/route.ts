import { NextRequest, NextResponse } from 'next/server'
import { configured } from '@/lib/db'
import { consumeLogin, sessionCookie, sessionOptions, sessionToken } from '@/lib/auth'

export async function POST(request: NextRequest) {
  const expired = () => new NextResponse(null, { status: 303, headers: { Location: '/auth/ouvrir?erreur=1' } })
  if (!configured() || request.headers.get('sec-fetch-site') === 'cross-site') return expired()
  const token = (await request.formData().catch(() => null))?.get('token')
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return expired()
  const user = await consumeLogin(token)
  if (!user) return expired()
  const response = new NextResponse(null, { status: 303, headers: { Location: '/' } })
  response.cookies.set(sessionCookie, await sessionToken(user), sessionOptions(!['localhost', '127.0.0.1'].includes(request.nextUrl.hostname)))
  return response
}
