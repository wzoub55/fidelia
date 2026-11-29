import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicLayout } from '@/components/public-layout'

export const metadata: Metadata = { title: 'Aide Rudia' }

export default function HelpPage() {
  const support = process.env.SUPPORT_EMAIL?.trim()

  return <PublicLayout>
    <section className="panel public-panel stack">
      <h1>Aide Rudia</h1>
      <p>Pour retrouver ta carte, ouvre la page d’inscription du commerce et sélectionne « Retrouver ma carte ».</p>
      <p>Pour une question sur tes passages ou une récompense, contacte directement le commerce qui gère ta carte.</p>
      {support && <a className="btn primary" href={'mailto:' + support}>Contacter l’assistance Rudia</a>}
      <Link className="btn outline" href="/">Retour à l’accueil</Link>
    </section>
  </PublicLayout>
}
