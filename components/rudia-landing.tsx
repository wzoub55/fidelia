'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowDown, ArrowRight, Check, Gift, QrCode, ScanLine, Sparkles, Store } from 'lucide-react'
import { Modal } from './presentation'
import styles from './rudia-landing.module.css'

type InstallEvent = Event & {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const steps = [
  { title: 'Créez votre carte', body: 'Choisissez vos couleurs, le nombre de passages et la récompense.', icon: Store },
  { title: 'Partagez votre QR', body: 'Affichez-le au comptoir. Vos clients s’inscrivent et retrouvent leur carte sur leur téléphone.', icon: QrCode },
  { title: 'Validez les passages', body: 'Scannez la carte en caisse. Rudia compte les passages et indique quand le cadeau est prêt.', icon: ScanLine },
]

function PlatformLogo({ platform }: { platform: 'android' | 'apple' }) {
  return <Image src={`/${platform}-platform.svg`} alt="" width={18} height={18} />
}

export function RudiaLanding({ launchFree, available, appleWallet, googleWallet, onStart }: {
  launchFree?: boolean; available: boolean; appleWallet: boolean; googleWallet: boolean; onStart: () => void
}) {
  const [installPrompt, setInstallPrompt] = useState<InstallEvent | null>(null)
  const [installHelp, setInstallHelp] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [stamps, setStamps] = useState(3)
  const rewardReady = stamps === 5

  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallEvent)
    }
    const finish = () => {
      setInstalled(true)
      setInstallPrompt(null)
      setInstallHelp(false)
    }
    window.addEventListener('beforeinstallprompt', capture)
    window.addEventListener('appinstalled', finish)
    return () => {
      window.removeEventListener('beforeinstallprompt', capture)
      window.removeEventListener('appinstalled', finish)
    }
  }, [])

  async function install() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true
    if (standalone) { setInstalled(true); return }
    if (!installPrompt) { setInstallHelp(true); return }

    setInstallPrompt(null)
    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
    } catch {
      setInstallHelp(true)
    }
  }

  return <div className={styles.landing}>
    <header className={`${styles.wrap} ${styles.header}`}>
      <Link href="/" className={styles.logo}>
        <Image src="/mark.svg" alt="" width={39} height={39} />
        <Image src="/rudia-wordmark.svg" alt="Rudia" width={96} height={32} />
      </Link>
      <nav aria-label="Navigation principale" className={styles.nav}>
        <a href="#fonctionnement">Comment ça marche</a>
        <Link href="/aide">FAQ et contact</Link>
      </nav>
      <button type="button" className={styles.login} disabled={!available} onClick={onStart}>Se connecter <ArrowRight size={16} /></button>
    </header>

    <main>
      <section className={`${styles.wrap} ${styles.hero}`} aria-labelledby="rudia-title">
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}><span /> La fidélité des commerces de proximité</p>
          <h1 id="rudia-title">Donnez envie<br /> de <em>revenir.</em></h1>
          <p className={styles.lead}>Reprenez les tampons de vos cartons papier sur une carte aux couleurs du commerce. Un QR pour s’inscrire, un scan en caisse et une bonne raison de revenir.</p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} disabled={!available} onClick={onStart}>Créer mon programme <ArrowRight size={19} /></button>
            <button type="button" className={styles.secondary} onClick={() => void install()}>
              <span className={styles.platformLogos} aria-hidden="true"><PlatformLogo platform="android" /><PlatformLogo platform="apple" /></span>
              {installed ? 'Application installée' : 'Installer la caisse'}
            </button>
          </div>
          {!available && <p role="status" className={styles.feedback}>La connexion par e-mail est temporairement indisponible.</p>}
          {launchFree && <p>Le lancement est gratuit, avec des cartes illimitées. Les SMS sont désactivés pendant cette période. Souscrire ensuite à une formule payante demande votre accord.</p>}
          {!googleWallet && <p>Sur Android, vos clients peuvent présenter leur carte dans le navigateur.</p>}
          <div className={styles.compatibility} aria-label="Disponibilité des cartes Wallet">
            <span><PlatformLogo platform="apple" /> Apple Wallet{!appleWallet && <small>Bientôt</small>}</span>
            <span><PlatformLogo platform="android" /> Google Wallet{!googleWallet && <small>Bientôt</small>}</span>
          </div>
        </div>

        <div className={styles.heroVisual}>
          <div className={styles.photoFrame}>
            <Image className={styles.photo} src="/rudia-comptoir.webp" alt="Une commerçante accueille un client à son comptoir" fill sizes="(max-width: 760px) 94vw, 52vw" preload />
          </div>
          <div className={styles.demo}>
            <div className={styles.demoHeading}>
              <span className={styles.demoIcon}><Sparkles size={20} /></span>
              <div><p>Carte de démonstration</p><h2>Le café offert</h2></div>
            </div>
            <div className={styles.stamps} aria-hidden="true">
              {[1, 2, 3, 4, 5].map(stamp => <span key={stamp} data-filled={stamp <= stamps}>
                {stamp === 5 ? <Gift size={18} /> : stamp <= stamps ? <Check size={18} /> : <span />}
              </span>)}
            </div>
            <div className={styles.demoFoot}>
              <p aria-live="polite" data-reward={rewardReady}>{rewardReady ? 'Cadeau débloqué !' : `${stamps} sur 5 passages`}</p>
              <button type="button" onClick={() => setStamps(current => current === 5 ? 3 : current + 1)}>{rewardReady ? 'Rejouer' : '+ 1 passage'}</button>
            </div>
          </div>
        </div>
        <a className={styles.discover} href="#fonctionnement"><ArrowDown size={16} /> Découvrir le fonctionnement</a>
      </section>

      <section className={`${styles.wrap} ${styles.how}`} id="fonctionnement" aria-labelledby="rudia-how">
        <h2 id="rudia-how">De votre comptoir à leur téléphone.</h2>
        <div className={styles.steps}>{steps.map(({ title, body, icon: Icon }) => <article key={title} className={styles.step}>
          <div className={styles.stepIcon}><Icon size={25} strokeWidth={1.8} /></div>
          <h3>{title}</h3><p>{body}</p>
        </article>)}</div>
      </section>

      <section className={`${styles.wrap} ${styles.closing}`} aria-labelledby="rudia-start">
        <div><h2 id="rudia-start">Prêt à accueillir<br /> vos habitués ?</h2><p>Créez votre espace commerçant et préparez votre première carte.</p></div>
        <button type="button" className={styles.closingButton} disabled={!available} onClick={onStart}>Créer mon programme <ArrowRight size={19} /></button>
      </section>
    </main>

    <footer className={`${styles.wrap} ${styles.footer}`}><p>Rudia · Fidélité des commerces de proximité</p><Link href="/tarifs">Tarifs</Link><Link href="/mentions-legales">Mentions légales</Link><Link href="/confidentialite">Confidentialité</Link><Link href="/cgu">Conditions</Link><Link href="/sous-traitance">Sous-traitance</Link><Link href="/aide">Aide et contact <ArrowRight size={15} /></Link></footer>

    {installHelp && <Modal title="Installer Rudia" onClose={() => setInstallHelp(false)}>
      <div className="stack">
        <p>Ajoutez Rudia à votre écran d’accueil pour retrouver rapidement votre espace commerçant.</p>
        <div><strong className={styles.platformLabel}><PlatformLogo platform="apple" /> iOS · iPhone ou iPad</strong><p>Dans Safari, ouvrez Partager, puis choisissez « Sur l’écran d’accueil ».</p></div>
        <div><strong className={styles.platformLabel}><PlatformLogo platform="android" /> Android</strong><p>Dans Chrome, ouvrez le menu ⋮ et choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».</p></div>
        <p><strong>Ordinateur</strong> · Dans Chrome ou Edge, utilisez l’icône d’installation dans la barre d’adresse ou l’option d’installation du menu.</p>
        <button type="button" className="btn primary" onClick={() => setInstallHelp(false)}>Compris</button>
      </div>
    </Modal>}
  </div>
}
