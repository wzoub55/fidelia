import { NextResponse, type NextRequest } from 'next/server'
import { activeWindow } from './scripts/maintenance-state.mjs'

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname
  if (path !== '/api/health') {
    const window = activeWindow()
    if (window) {
      const message = 'Rudia est en maintenance. Veuillez réessayer dans quelques minutes.'
      const headers = { 'Cache-Control': 'no-store', 'Retry-After': String(Math.max(60, Math.ceil(((Date.parse(window.end || '') || Date.now()) - Date.now()) / 1000))), 'X-Rudia-Maintenance': 'active' }
      if (path.startsWith('/api/')) return NextResponse.json({ error: message }, { status: 503, headers })
      return new NextResponse('<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Maintenance Rudia</title><main><h1>Maintenance en cours</h1><p>' + message + '</p></main></html>', { status: 503, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } })
    }
  }
  if (path.startsWith('/api/') || path.startsWith('/_next/') || /\.[^/]+$/.test(path)) return NextResponse.next()
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const dev = process.env.NODE_ENV === 'development'
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'nonce-" + nonce + "' 'strict-dynamic'" + (dev ? " 'unsafe-eval'" : ''),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "connect-src 'self'" + (dev ? ' ws: wss:' : ''),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
  const headers = new Headers(request.headers)
  headers.set('Content-Security-Policy', policy)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', policy)
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

export const config = { matcher: ['/((?!_next/).*)'] }
