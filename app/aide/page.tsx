import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicLayout } from '@/components/public-layout'
import { supportEmail } from '@/lib/support'

export const metadata: Metadata = { title: 'Aide Rudia' }

export default function HelpPage() {
  const support = supportEmail()

  return <PublicLayout>
    <section className="panel public-panel stack">
      <div><h1>Aide Rudia</h1><p className="muted">Cartes de fidélité et assistance pour les commerces.</p></div>
      <nav className="public-links" aria-label="Dans cette page">
        <a href="#questions">Questions fréquentes</a><a href="#contact">Contact</a>
      </nav>
      <section className="stack support-questions" id="questions">
        <h2>Questions fréquentes</h2>
        <details>
          <summary>Comment obtenir ou retrouver ma carte&nbsp;?</summary>
          <p>Scannez le QR d’inscription du commerce ou ouvrez son lien. Si vous avez déjà une carte, choisissez « Retrouver ma carte » et utilisez l’adresse e-mail donnée lors de l’inscription.</p>
        </details>
        <details>
          <summary>Comment ajouter ma carte à Apple Wallet ou Google Wallet&nbsp;?</summary>
          <p>Ouvrez votre carte sur votre téléphone et touchez le bouton Apple Wallet ou Google Wallet s’il est proposé. Vous pouvez aussi présenter la carte depuis votre navigateur.</p>
        </details>
        <details>
          <summary>Comment installer l’espace commerçant Rudia&nbsp;?</summary>
          <p>Depuis l’accueil, choisissez « Installer la caisse ». Sur iPhone, ouvrez Rudia dans Safari, puis utilisez Partager → Sur l’écran d’accueil. Sur Android, utilisez le menu de Chrome pour installer l’application ou l’ajouter à l’écran d’accueil.</p>
        </details>
        <details>
          <summary>À qui signaler un passage manquant ou demander une récompense&nbsp;?</summary>
          <p>Adressez-vous au commerce indiqué sur votre carte. C’est lui qui valide vos passages et gère les conditions de sa récompense.</p>
        </details>
        <details>
          <summary>Comment gérer mes données et les offres reçues&nbsp;?</summary>
          <p>Ouvrez « Mes données » sur votre carte pour consulter vos options d’export ou de suppression. Ouvrez « Notifications et offres » pour modifier vos préférences.</p>
        </details>
        <details>
          <summary>Comment inscrire mes clients en tant que commerçant&nbsp;?</summary>
          <p>Dans votre espace commerçant, ouvrez « Programme » pour télécharger l’affiche. Vos clients peuvent scanner son QR pour créer leur carte.</p>
        </details>
      </section>
      <section className="stack" id="contact">
        <h2>Contact</h2>
        <p>Pour un problème de connexion ou de Wallet, indiquez le nom du commerce et le modèle de votre téléphone. Gardez votre code de connexion et le QR de votre carte privés.</p>
        {support && <a className="btn primary" href={'mailto:' + support}>Contacter l’assistance Rudia</a>}
        {!support && <p className="muted">Si votre demande concerne une carte, le commerce peut vous aider à retrouver son lien.</p>}
      </section>
      <Link className="btn outline" href="/">Retour à l’accueil</Link>
    </section>
  </PublicLayout>
}
