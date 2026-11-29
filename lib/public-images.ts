import 'server-only'
import { createHash } from 'node:crypto'
import { isIP } from 'node:net'

const requests = new Map<string, { count: number; expires: number }>()
let lastPrune = 0
const minute = 60_000
const policy = 'public, max-age=300, s-maxage=300'
const unavailable = (status: number, retryAfter: string) => new Response(null, {
  status, headers: { 'Cache-Control': 'no-store', 'Retry-After': retryAfter },
})

export function limitPublicImages(request: Request, scope: 'poster' | 'wallet') {
  const now = Date.now()
  if (now - lastPrune >= minute) {
    for (const [key, value] of requests) if (value.expires <= now) requests.delete(key)
    lastPrune = now
  }
  // The production reverse proxy sets the client IP and the app is accessible only through it.
  const forwarded = request.headers.get('x-forwarded-for')?.split(',', 1)[0].trim() ?? ''
  const ip = isIP(forwarded) ? forwarded : 'unknown'
  const key = scope + ':' + ip
  const current = requests.get(key)
  const entry = current && current.expires > now ? current : { count: 0, expires: now + minute }
  if ((!current && requests.size >= 8192) || entry.count >= (scope === 'poster' ? 30 : 120)) {
    return unavailable(429, String(Math.max(1, Math.ceil((entry.expires - now) / 1000))))
  }
  entry.count += 1
  requests.set(key, entry)
}

type CachedImage = { png: Buffer; etag: string; expires: number }
const images = new Map<string, CachedImage>()
const pending = new Map<string, Promise<CachedImage>>()
const maxBytes = 24 * 1024 * 1024
let bytes = 0

export async function renderedPublicImage(request: Request, identity: unknown[], draw: () => Promise<Buffer>, extraHeaders?: HeadersInit) {
  const key = createHash('sha256').update(JSON.stringify(identity)).digest('hex')
  let image = images.get(key)
  if (image) {
    images.delete(key)
    if (image.expires > Date.now()) images.set(key, image)
    else {
      bytes -= image.png.length
      image = undefined
    }
  }
  if (!image) {
    let render = pending.get(key)
    if (!render) {
      if (pending.size >= 8) return unavailable(503, '2')
      render = Promise.resolve().then(draw).then(png => {
        const entry = { png, etag: '"' + createHash('sha256').update(png).digest('hex') + '"', expires: Date.now() + 15 * minute }
        if (png.length <= maxBytes) {
          for (const [oldKey, oldImage] of images) {
            if (images.size < 256 && bytes + png.length <= maxBytes) break
            images.delete(oldKey)
            bytes -= oldImage.png.length
          }
          images.set(key, entry)
          bytes += png.length
        }
        return entry
      }).finally(() => pending.delete(key))
      pending.set(key, render)
    }
    image = await render
  }
  const headers = new Headers(extraHeaders)
  headers.set('ETag', image.etag)
  headers.set('Cache-Control', policy)
  const validators = request.headers.get('if-none-match')?.split(',').map(tag => tag.trim().replace(/^W\//, ''))
  if (validators?.some(tag => tag === '*' || tag === image.etag)) return new Response(null, { status: 304, headers })
  headers.set('Content-Type', 'image/png')
  return new Response(Uint8Array.from(image.png), { headers })
}
