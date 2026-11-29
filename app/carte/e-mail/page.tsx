import Link from 'next/link'
import { MailCheck } from 'lucide-react'
import { PublicLayout } from '@/components/public-layout'

export default async function CheckEmail({ searchParams }: { searchParams: Promise<{ commerce?: string }> }) {
  const { commerce } = await searchParams
  return <PublicLayout><section className="panel public-panel stack">
    <div className="feature-icon purple"><MailCheck size={22} /></div>
    <h1>Retrouver votre carte</h1>
    <p>Si votre adresse correspond à une carte et que le message peut être remis, vous recevrez un lien valable 20 minutes.</p>
    <p>Vérifiez vos courriers indésirables. Si aucun message n’arrive, vérifiez votre adresse ou demandez de l’aide au comptoir.</p>
    {commerce && /^[a-z0-9-]{2,80}$/.test(commerce) && <Link className="btn primary" href={'/inscription/' + commerce + '?mode=recuperer'}>Vérifier mon adresse et réessayer</Link>}
    <Link className="btn outline" href="/aide">Aide et contact</Link>
  </section></PublicLayout>
}
