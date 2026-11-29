import { notFound } from 'next/navigation'
import QRCode from 'qrcode'
import { origin } from '@/lib/db'
import { publicShop } from '@/lib/public'
import { PublicLayout } from '@/components/public-layout'
import { Print } from '@/components/print'
export const dynamic = 'force-dynamic'

export default async function Poster({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const shop = await publicShop(slug)
  if (!shop) notFound()
  const url = origin() + '/inscription/' + shop.slug
  const qr = await QRCode.toDataURL(url, { width: 520, margin: 2 })
  return <PublicLayout><section className="panel public-panel poster"><p style={{ color: shop.color }}>{shop.name}</p><h1>Votre carte fidélité</h1><p>{shop.program.threshold} × {shop.program.purchase} · {shop.program.reward}</p><img className="poster-qr" src={qr} alt="QR d’inscription" width="230" height="230" /><strong>Scannez pour vous inscrire</strong><a href={url}>{url}</a><Print /></section></PublicLayout>
}
