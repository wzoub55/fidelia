import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PublicLayout } from '@/components/public-layout'
import { publicShop } from '@/lib/public'
export const dynamic = 'force-dynamic'
export default async function Privacy({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const shop = await publicShop(slug)
  if (!shop) notFound()
  return <PublicLayout><section className="panel public-panel stack"><h1>Vos données</h1>
    <p>{shop.name} utilise votre prénom, votre adresse e-mail et vos passages pour gérer votre carte de fidélité. Le nom, le téléphone et la date d’anniversaire (jour et mois) sont facultatifs.</p>
    <p>Votre adresse e-mail sert à retrouver votre carte sur un autre appareil. Les offres par e-mail ne sont envoyées qu’après confirmation de votre adresse, et seulement si vous les avez acceptées. Les offres par SMS reposent sur un accord distinct.</p>
    <p>Lorsque la carte est ajoutée à Apple Wallet ou Google Wallet, {shop.name} peut y afficher un message (au plus un par jour). Vous pouvez désactiver ces messages dans « Mes préférences » ou dans les réglages de la carte sur votre téléphone.</p>
    <p>Si vous parrainez un proche, il voit seulement le nom du commerce ; vos données ne lui sont pas communiquées. Les commerces partenaires ne reçoivent aucune donnée : leur offre s’affiche sur votre carte. Lors d’une inscription par un lien partenaire, le commerce d’accueil conserve l’origine du lien pour compter les premiers achats apportés.</p>
    <p>Depuis votre carte, vous pouvez exporter vos données, corriger vos coordonnées ou supprimer votre carte. Pour toute autre demande, contactez {shop.name} en indiquant l’adresse utilisée lors de l’inscription.</p>
    <Link href="/confidentialite">Politique de confidentialité de Rudia</Link><Link href="/mentions-legales">Éditeur et contact</Link><a className="btn outline" href={'/inscription/' + slug}>Retour à l’inscription</a></section></PublicLayout>
}
