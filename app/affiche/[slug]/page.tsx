import Image from 'next/image'
import { notFound } from 'next/navigation'
import QRCode from 'qrcode'
import { Download } from 'lucide-react'
import { origin } from '@/lib/db'
import { publicShop } from '@/lib/public'
import { PublicLayout } from '@/components/public-layout'
import { Print } from '@/components/print'
import { ShareLink } from '@/components/share'
export const dynamic = 'force-dynamic'

export default async function Poster({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const shop = await publicShop(slug)
  if (!shop) notFound()
  const url = origin() + '/inscription/' + shop.slug
  const qr = await QRCode.toDataURL(url, { width: 520, margin: 2 })
  return <PublicLayout><section className="panel public-panel poster"><p style={{ color: shop.color }}>{shop.name}</p><h1>Votre carte fidélité</h1><p>{shop.program.threshold} × {shop.program.purchase} · {shop.program.reward}</p><Image unoptimized className="poster-qr" src={qr} alt="QR d’inscription" width="230" height="230" /><strong>Scannez pour vous inscrire</strong><a href={url}>{url}</a>
    <div className="stack no-print" style={{ marginTop: 16, width: '100%' }}>
      <a className="btn primary" href={'/affiche/' + shop.slug + '/image'} download={'affiche-' + shop.slug + '.png'}><Download size={17} /> Télécharger l’affiche (image A5)</a>
      <Print />
      <p className="muted small">Envoyez l’image à votre imprimeur ou imprimez-la en A5. Vous pouvez aussi partager le lien d’inscription :</p>
      <ShareLink url={url} text={'Créez votre carte de fidélité ' + shop.name + ' :'} />
    </div></section></PublicLayout>
}
