import { NextRequest, NextResponse } from 'next/server'
import { configured, rpcValue } from '@/lib/db'
import { hash, memberCookie, signMember } from '@/lib/public'

export async function POST(request: NextRequest) {
  const invalid = () => NextResponse.redirect(new URL('/carte/verification?erreur=1', request.url), 303)
  if (request.headers.get('sec-fetch-site') === 'cross-site') return invalid()
  const token = (await request.formData().catch(() => null))?.get('token')
  if (!configured() || typeof token !== 'string' || !/^[\w-]{43}$/.test(token) || !process.env.MEMBER_SIGNING_SECRET || process.env.MEMBER_SIGNING_SECRET.length < 32) return invalid()
  const id = await rpcValue<string>('fidelia_consume_member', { p_hash: hash(token) }).catch(() => null)
  if (!id) return invalid()
  const response = NextResponse.redirect(new URL('/carte/' + id, request.url), 303)
  response.cookies.set(memberCookie(id), await signMember(id, 'card'), { httpOnly: true, sameSite: 'lax', secure: !['localhost', '127.0.0.1'].includes(request.nextUrl.hostname), path: '/', maxAge: 3600 })
  return response
}
