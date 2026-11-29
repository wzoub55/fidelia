import Image from 'next/image'
import { notFound } from 'next/navigation'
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
  const image = '/affiche/' + shop.slug + '/image'
  return <PublicLayout><section className="panel public-panel poster">
    <Image unoptimized className="poster-art" src={image} alt={'Affiche de fidélité de ' + shop.name + ' avec QR d’inscription · ' + shop.program.reward} width={1240} height={1748} />
    <div className="stack no-print" style={{ marginTop: 16, width: '100%' }}>
      <a className="btn primary" href={image} download={'affiche-' + shop.slug + '.png'}><Download size={17} /> Télécharger l’affiche (image A5)</a>
      <Print />
      <p className="muted small">Envoyez l’image à votre imprimeur ou imprimez-la en A5. Vous pouvez aussi partager le lien d’inscription :</p>
      <ShareLink url={url} text={'Créez votre carte de fidélité ' + shop.name + ' :'} />
    </div></section></PublicLayout>
}
