import Link from 'next/link'
import { PublicLayout } from '@/components/public-layout'
import { subscriptionPrices } from '@/lib/billing'
import { features } from '@/lib/features'

export default async function Pricing() {
  const flags = await features()
  const prices = flags.launchFree ? {} : await subscriptionPrices().catch(() => ({} as Record<string, string>))
  return <PublicLayout><section className="panel public-panel stack"><h1>Tarifs commerçants</h1>
    {flags.launchFree ? <><h2>Lancement gratuit</h2><p>Cartes illimitées et accès aux fonctions disponibles. Les SMS sont désactivés. Le passage à un abonnement payant nécessite votre souscription.</p></> :
      <><h2>Formules disponibles</h2><p>Vous pouvez commencer avec le programme gratuit.</p>
        {Object.entries(prices).map(([key, price]) => <p key={key}>{key === 'pro' ? 'Pro' : 'Essentiel'} · {price}</p>)}
        {!Object.keys(prices).length && <p>Les tarifs payants sont actuellement indisponibles.</p>}</>}
    <Link href="/cgu">Conditions commerçants</Link><Link href="/">Retour à l’accueil</Link>
  </section></PublicLayout>
}
