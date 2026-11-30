import Link from 'next/link'
import { PublicLayout } from '@/components/public-layout'

import { currentUser } from '@/lib/auth'
import { AccountDeletionForm } from '@/components/account-deletion'

export default async function AccountDeletion() {
  const user = await currentUser()
  return <PublicLayout><section className="panel public-panel stack">
    <h1>Supprimer mon compte Rudia</h1>
    <p>Cette demande concerne votre compte commerçant ou équipier dans tous vos établissements. YUKY la traite sous 30 jours et vous confirme la suppression par e-mail.</p>
    <AccountDeletionForm email={user?.email} />
    <p>Si vous avez perdu l’accès à votre adresse, <a href="mailto:contact@yuky.fr">contactez YUKY</a> pour vérifier votre identité.</p>
    <p>Adresse de contact : contact@yuky.fr. La demande concerne vos accès et coordonnées. Les cartes du commerce et les accès des autres équipiers sont gérés séparément. La politique de confidentialité détaille les délais concernant le compte, les journaux et les sauvegardes.</p>
    <h2>Supprimer ma carte de fidélité</h2>
    <p>Ouvrez votre carte, puis « Mes données » pour demander sa suppression. Si vous ne pouvez plus ouvrir la carte, contactez le commerce qui vous l’a délivrée.</p>
    <Link href="/confidentialite">Lire la politique de confidentialité</Link>
  </section></PublicLayout>
}
