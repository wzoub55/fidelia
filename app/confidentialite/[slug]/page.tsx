import { notFound } from 'next/navigation'
import { PublicLayout } from '@/components/public-layout'
import { publicShop } from '@/lib/public'
export const dynamic = 'force-dynamic'
export default async function Privacy({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const shop = await publicShop(slug)
  if (!shop) notFound()
  return <PublicLayout><section className="panel public-panel stack"><h1>Vos données</h1><p>{shop.name} utilise votre nom, vos coordonnées et vos passages pour gérer votre programme de fidélité et récupérer votre carte.</p><p>Les offres par e-mail et par SMS reposent sur deux accords distincts. Vous pouvez les retirer depuis votre carte ou avec le lien transmis par le commerce.</p><p>Pour demander l’accès, la rectification, l’export ou la suppression de vos données, contactez {shop.name} et indiquez l’adresse que vous avez utilisée pour vous inscrire.</p><a className="btn outline" href={'/inscription/' + slug}>Retour à l’inscription</a></section></PublicLayout>
}
