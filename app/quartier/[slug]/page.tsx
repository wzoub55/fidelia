import { notFound } from 'next/navigation'
import { Store } from 'lucide-react'
import { PublicLayout } from '@/components/public-layout'
import { partners, publicShop } from '@/lib/public'
export const dynamic = 'force-dynamic'

// Vitrine du réseau de quartier : les commerces partenaires et leurs offres croisées.
export default async function Neighbourhood({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const shop = await publicShop(slug)
  if (!shop) notFound()
  const list = await partners(shop.id)
  return <PublicLayout><section className="panel public-panel stack"><p className="muted">{shop.name}</p><h1>Les commerces partenaires</h1>
    <p className="muted">Présentez votre carte {shop.name} chez ces commerces du quartier pour profiter de leur offre.</p>
    {list.length ? list.map(item => <div className="manage-item" key={item.slug}><div><strong><Store size={15} /> {item.name}</strong><small>{item.offer ?? 'Commerce partenaire'}</small></div><a className="text-btn" href={'/inscription/' + item.slug + '?voisin=' + encodeURIComponent(shop.slug)}>Leur carte</a></div>) : <p className="muted">Aucun partenaire pour le moment.</p>}
    <a className="btn outline" href={'/inscription/' + slug}>Retour à {shop.name}</a></section></PublicLayout>
}
