import { NextRequest } from 'next/server'
import { z } from 'zod'
import { configured, row } from '@/lib/db'
import { logoArt, stampArt } from '@/lib/wallet'
import { limitPublicImages, renderedPublicImage } from '@/lib/public-images'
export async function GET(request: NextRequest, { params }: { params: Promise<{ shop: string; asset: string }> }) {
  const limited = limitPublicImages(request, 'wallet')
  if (limited) return limited
  const { shop, asset } = await params
  const uuid = z.string().uuid()
  if (!configured() || !uuid.safeParse(shop).success || (asset !== 'logo' && !uuid.safeParse(asset).success)) return new Response(null, { status: 404 })
  const brand = await row<{ name: string; color: string; logo: string | null }>('select name,color,logo from fidelia.shops where id=$1 and not suspended', [shop])
  if (!brand) return new Response(null, { status: 404 })
  if (asset === 'logo') {
    return renderedPublicImage(request, ['logo-v1', brand.name, brand.color, brand.logo],
      () => logoArt(brand.name, brand.color, brand.logo))
  }
  const program = await row<{ threshold: number }>('select threshold from fidelia.programs where id=$1 and shop_id=$2', [asset, shop])
  const count = Number(request.nextUrl.searchParams.get('count'))
  if (!program || !Number.isInteger(count) || count < 0 || count > program.threshold) return new Response(null, { status: 404 })
  return renderedPublicImage(request, ['stamps-v1', brand.color, count, program.threshold],
    () => stampArt(brand.color, count, program.threshold))
}
