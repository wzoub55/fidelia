import { NextRequest } from 'next/server'
import { z } from 'zod'
import { configured, row } from '@/lib/db'
import { logoArt, stampArt } from '@/lib/wallet'
export async function GET(request: NextRequest, { params }: { params: Promise<{ shop: string; asset: string }> }) {
  const { shop, asset } = await params
  const uuid = z.string().uuid()
  if (!configured() || !uuid.safeParse(shop).success || (asset !== 'logo' && !uuid.safeParse(asset).success)) return new Response(null, { status: 404 })
  const brand = await row<{ name: string; color: string; logo: string | null }>('select name,color,logo from fidelia.shops where id=$1', [shop])
  if (!brand) return new Response(null, { status: 404 })
  let png: Buffer
  if (asset === 'logo') png = await logoArt(brand.name, brand.color, brand.logo)
  else {
    const program = await row<{ threshold: number }>('select threshold from fidelia.programs where id=$1 and shop_id=$2', [asset, shop])
    const count = Number(request.nextUrl.searchParams.get('count'))
    if (!program || !Number.isInteger(count) || count < 0 || count > program.threshold) return new Response(null, { status: 404 })
    png = await stampArt(brand.color, count, program.threshold)
  }
  return new Response(Uint8Array.from(png), { headers: { 'Content-Type': 'image/png', 'Cache-Control': request.nextUrl.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=300' } })
}
