import Link from 'next/link'
import { PublicLayout } from '@/components/public-layout'
import { subscriptionPrices } from '@/lib/billing'
import { features } from '@/lib/features'

export default async function Pricing() {
  const flags = await features()
  const prices = flags.launchFree ? {} : await subscriptionPrices().catch(() => ({} as Record<string, string>))
  return <PublicLayout><section className="panel public-panel stack"><h1>Tarifs commerçants</h1>
    {flags.launchFree ? <><h2>Gratuit jusqu’à 50 clients actifs par commerce</h2><p>Chaque compte peut ouvrir un établissement, sans carte bancaire. À 50 cartes actives, les nouvelles inscriptions sont suspendues. Les clients déjà inscrits continuent à cumuler des passages et à utiliser leurs cadeaux.</p><p>Pour accueillir davantage de clients, <Link href="/aide">contactez-nous</Link>. Les abonnements payants et les campagnes SMS seront proposés lors d’une future mise à jour.</p></> :
      <><h2>Formules disponibles</h2><p>Les formules Gratuit et Essentiel permettent d’ouvrir un établissement. Avec la formule Pro, un gérant peut en ouvrir plusieurs depuis le même compte.</p>
        {Object.entries(prices).map(([key, price]) => <p key={key}>{key === 'pro' ? 'Pro' : 'Essentiel'} · {price}</p>)}
        {!Object.keys(prices).length && <p>Les tarifs payants sont actuellement indisponibles.</p>}</>}
    <Link href="/cgu">Conditions commerçants</Link><Link href="/">Retour à l’accueil</Link>
  </section></PublicLayout>
}
