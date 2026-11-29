import { z } from 'zod'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.string().uuid().safeParse((await params).id)
  if (!id.success) return new Response(null, { status: 404 })
  const card = '/carte/' + id.data
  return Response.json({
    id: card, name: 'Ma carte Rudia', short_name: 'Ma carte', start_url: card,
    scope: '/carte/', display: 'standalone', background_color: '#f9f8fc', theme_color: '#f9f8fc',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'private, no-store' } })
}
