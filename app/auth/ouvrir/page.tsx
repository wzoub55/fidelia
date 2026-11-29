import { PublicLayout } from '@/components/public-layout'
import Link from 'next/link'
export const dynamic = 'force-dynamic'
// La confirmation par bouton évite qu’un antivirus de messagerie consomme le lien en l’ouvrant.
export default async function StaffSignIn({ searchParams }: { searchParams: Promise<{ token?: string; erreur?: string }> }) {
  const { token: value, erreur } = await searchParams
  const valid = typeof value === 'string' && /^[\w-]{43}$/.test(value)
  return <PublicLayout><section className="panel public-panel stack"><h1>Ouvrir mon espace</h1>{valid ? <><p className="muted">Confirmez votre connexion à Rudia.</p><form className="stack" action="/auth/confirm" method="post"><input type="hidden" name="token" value={value} /><button className="btn primary">Se connecter</button></form></> : <><p className="muted">{erreur ? 'Ce lien a expiré ou a déjà été utilisé. Demandez un nouveau code de connexion.' : 'Demandez un nouveau lien de connexion.'}</p><Link className="btn outline" href="/">Revenir à Rudia</Link></>}</section></PublicLayout>
}
