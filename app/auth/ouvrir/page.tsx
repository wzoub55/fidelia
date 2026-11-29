import { PublicLayout } from '@/components/public-layout'
export const dynamic = 'force-dynamic'
// La confirmation par bouton évite qu’un antivirus de messagerie consomme le lien en l’ouvrant.
export default async function StaffSignIn({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const value = (await searchParams).token
  const valid = typeof value === 'string' && /^[\w-]{43}$/.test(value)
  return <PublicLayout><section className="panel public-panel stack"><h1>Ouvrir mon espace</h1>{valid ? <><p className="muted">Confirmez votre connexion à Fidélia.</p><form className="stack" action="/auth/confirm" method="post"><input type="hidden" name="token" value={value} /><button className="btn primary">Se connecter</button></form></> : <><p className="muted">Demandez un nouveau lien de connexion.</p><a className="btn outline" href="/">Revenir à Fidélia</a></>}</section></PublicLayout>
}
