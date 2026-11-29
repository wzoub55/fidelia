import { PublicLayout } from '@/components/public-layout'
export const dynamic = 'force-dynamic'
export default async function Verify({ searchParams }: { searchParams: Promise<{ token?: string; erreur?: string }> }) {
  const { token, erreur } = await searchParams
  const valid = token && /^[a-zA-Z0-9_-]{43}$/.test(token) && !erreur
  return <PublicLayout><section className="panel public-panel"><h1>{valid ? 'Ouvrir ma carte' : 'Lien indisponible'}</h1>{valid ? <><p className="muted">Confirmez l’ouverture pour accéder à votre carte.</p><form method="post" action="/api/membre/verifier"><input type="hidden" name="token" value={token} /><button className="btn primary">Voir ma carte</button></form></> : <p className="muted">Demandez un nouveau lien sur la page de votre établissement.</p>}</section></PublicLayout>
}
