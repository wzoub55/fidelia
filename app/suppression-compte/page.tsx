import Link from 'next/link'
import { PublicLayout } from '@/components/public-layout'

export default function AccountDeletion() {
  return <PublicLayout><section className="panel public-panel stack">
    <h1>Supprimer mon compte Rudia</h1>
    <p>Pour demander la suppression de votre compte commerçant ou équipier et des données personnelles associées, écrivez à YUKY depuis votre adresse de connexion. Indiquez le commerce concerné. Si vous avez perdu l’accès à cette adresse, précisez-le pour que l’assistance puisse vérifier votre identité.</p>
    <a className="btn primary" href="mailto:contact@yuky.fr?subject=Suppression%20de%20mon%20compte%20Rudia">Demander la suppression par e-mail</a>
    <p>Adresse de contact : contact@yuky.fr. La demande concerne vos accès et coordonnées. Les cartes du commerce et les accès des autres équipiers sont gérés séparément. La politique de confidentialité détaille les délais concernant le compte, les journaux et les sauvegardes.</p>
    <h2>Supprimer ma carte de fidélité</h2>
    <p>Ouvrez votre carte, puis « Mes données » pour demander sa suppression. Si vous ne pouvez plus ouvrir la carte, contactez le commerce qui vous l’a délivrée.</p>
    <Link href="/confidentialite">Lire la politique de confidentialité</Link>
  </section></PublicLayout>
}
