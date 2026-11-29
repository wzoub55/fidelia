import { NextRequest, NextResponse } from 'next/server'
import { configured, rpcValue } from '@/lib/db'
import { hash, memberCookie, memberCookieOptions, signMember } from '@/lib/public'

export async function POST(request: NextRequest) {
  const invalid = () => new NextResponse(null, { status: 303, headers: { Location: '/carte/verification?erreur=1' } })
  if (request.headers.get('sec-fetch-site') === 'cross-site') return invalid()
  const token = (await request.formData().catch(() => null))?.get('token')
  if (!configured() || typeof token !== 'string' || !/^[\w-]{43}$/.test(token) || !process.env.MEMBER_SIGNING_SECRET || process.env.MEMBER_SIGNING_SECRET.length < 32) return invalid()
  const id = await rpcValue<string>('fidelia_consume_member', { p_hash: hash(token) }).catch(() => null)
  if (!id) return invalid()
  const response = new NextResponse(null, { status: 303, headers: { Location: '/carte/' + id + '?verifie=1' } })
  response.cookies.set(memberCookie(id), await signMember(id, 'card', '180d'), memberCookieOptions(request))
  return response
}
