import Link from 'next/link'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { notFound } from 'next/navigation'
import { PublicLayout } from '@/components/public-layout'
import { supportEmail } from '@/lib/support'

const documents = new Map([
  ['mentions-legales', ['Mentions légales', 'mentions-legales.md']],
  ['confidentialite', ['Confidentialité', 'confidentialite-fidelia.md']],
  ['cgu', ['Conditions commerçants', 'conditions-commercants.md']],
  ['sous-traitance', ['Accord de sous-traitance', 'sous-traitance.md']],
])

export default async function LegalDocument({ params }: { params: Promise<{ document: string }> }) {
  const slug = (await params).document
  const entry = documents.get(slug)
  if (!entry) notFound()
  const [title, filename] = entry
  const folder = process.env.RUDIA_APPROVED_LEGAL_DIR
  let content = folder ? await readFile(join(folder, filename), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return ''
    throw error
  }) : ''
  if (slug === 'confidentialite' && !content.trim()) {
    content = await readFile(join(process.cwd(), 'docs', 'juridique', filename), 'utf8')
  }
  const email = supportEmail()
  return <PublicLayout><section className="panel public-panel stack"><h1>{title}</h1>
    {slug === 'mentions-legales' && !content.trim() && <><h2>Éditeur</h2><p>Wael Zoubert, entrepreneur individuel, nom commercial YUKY.<br />200 rue de la Croix Nivert, 75015 Paris.<br />SIREN 989 976 352 · SIRET du siège 989 976 352 00017.</p><a href="https://annuaire-entreprises.data.gouv.fr/entreprise/989976352">Fiche de l’éditeur au registre</a></>}
    {content.trim() ? content.split(/\r?\n/).filter(line => line.trim() && !line.startsWith('# ')).map((line, index) =>
      line.startsWith('## ') ? <h2 key={index}>{line.slice(3)}</h2> : <p key={index}>{line}</p>
    ) : <p>Ce document est en cours de publication. Pour le demander, contactez l’assistance Rudia.</p>}
    {email && <a href={'mailto:' + email}>Contacter l’assistance</a>}
    {slug === 'confidentialite' && <Link href="/suppression-compte">Demander la suppression de mon compte ou de ma carte</Link>}
    <Link href="/aide">Aide et contact</Link></section></PublicLayout>
}
