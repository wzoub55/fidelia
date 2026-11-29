import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

const moduleUrl = source => 'data:text/javascript,' + encodeURIComponent(source)
const dbUrl = moduleUrl(`
  export const state = { configured: true, member: '11111111-1111-4111-8111-111111111111' }
  export const configured = () => state.configured
  export const rpcValue = async () => state.member
`)
const authUrl = moduleUrl(`
  export const state = { user: { id: 'staff', email: 'staff@example.invalid' } }
  export const sessionCookie = 'rudia-session'
  export const sessionOptions = secure => ({ httpOnly: true, sameSite: 'lax', secure, path: '/' })
  export const sessionToken = async () => 'staff-session'
  export const consumeLogin = async () => state.user
`)
const publicUrl = moduleUrl(`
  export const hash = value => 'hash-' + value
  export const memberCookie = id => 'rudia-card-' + id
  export const memberCookieOptions = () => ({ httpOnly: true, sameSite: 'lax', secure: true, path: '/' })
  export const signMember = async () => 'member-session'
`)
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const mocks = new Map([['next/server', 'next/server.js'], ['@/lib/db', dbUrl], ['@/lib/auth', authUrl], ['@/lib/public', publicUrl]])
    return nextResolve(mocks.get(specifier) ?? specifier, context)
  },
})
const { POST: confirmStaff } = await import('../app/auth/confirm/route.ts')
const { POST: confirmMember } = await import('../app/api/membre/verifier/route.ts')
const { state: db } = await import(dbUrl)
const { state: auth } = await import(authUrl)
hooks.deregister()

const token = 'a'.repeat(43)
const request = (path, value = token) => {
  const url = 'https://0.0.0.0:3000' + path
  const request = new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin' },
    body: new URLSearchParams({ token: value }),
  })
  Object.defineProperty(request, 'nextUrl', { value: new URL(url) })
  return request
}

test('La confirmation commerçant reste sur le domaine public derrière le proxy', async () => {
  auth.user = { id: 'staff', email: 'staff@example.invalid' }
  const response = await confirmStaff(request('/auth/confirm'))
  assert.equal(response.status, 303)
  assert.equal(response.headers.get('location'), '/')
  assert.match(response.headers.get('set-cookie'), /rudia-session=staff-session/)

  auth.user = null
  const expired = await confirmStaff(request('/auth/confirm'))
  assert.equal(expired.headers.get('location'), '/auth/ouvrir?erreur=1')
  assert.equal(expired.headers.get('set-cookie'), null)
})

test('La confirmation client reste sur le domaine public derrière le proxy', async () => {
  db.member = '11111111-1111-4111-8111-111111111111'
  const secret = process.env.MEMBER_SIGNING_SECRET
  process.env.MEMBER_SIGNING_SECRET = 's'.repeat(32)
  try {
    const response = await confirmMember(request('/api/membre/verifier'))
    assert.equal(response.status, 303)
    assert.equal(response.headers.get('location'), '/carte/' + db.member + '?verifie=1')
    assert.match(response.headers.get('set-cookie'), /rudia-card-11111111-1111-4111-8111-111111111111=member-session/)

    db.member = null
    const expired = await confirmMember(request('/api/membre/verifier'))
    assert.equal(expired.headers.get('location'), '/carte/verification?erreur=1')
    assert.equal(expired.headers.get('set-cookie'), null)
  } finally {
    if (secret === undefined) delete process.env.MEMBER_SIGNING_SECRET
    else process.env.MEMBER_SIGNING_SECRET = secret
  }
})
