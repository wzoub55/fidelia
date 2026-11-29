import { cardInk } from '@/lib/card-contrast'
import Image from 'next/image'
import { Check, QrCode, Store } from 'lucide-react'
import { rewardReady } from '@/lib/card-rules'
import type { CSSProperties, ReactNode } from 'react'

export function PublicLayout({ children, shopColor }: { children: ReactNode; shopColor?: string }) {
  if (shopColor) return <main className="public-page shop-public-page" style={{ '--shop-accent': shopColor, '--shop-accent-ink': cardInk(shopColor) } as CSSProperties}><div className="public-wrap">{children}</div></main>
  return <main className="public-page"><div className="public-wrap"><div className="public-header"><Image unoptimized src="/mark.svg" alt="" width="32" height="32" /><Image unoptimized className="brand-wordmark" src="/rudia-wordmark.svg" alt="Rudia" width="74" height="25" /><span>CARTE DE FIDÉLITÉ</span></div>{children}</div></main>
}
export function PassPreview({ name, logo, color, count, threshold, reward, first, qr, code }: { name: string; logo?: string | null; color: string; count: number; threshold: number; reward: string; first?: string; qr?: string; code?: string }) {
  const columns = Math.min(6, Math.ceil(threshold / (threshold > 4 ? 2 : 1)))
  const remaining = threshold - count
  return <div className="wallet-preview" style={{ '--card-ink': cardInk(color), '--card-color': color, '--columns': columns } as CSSProperties}>
    <div className="wallet-title">{logo ? <Image unoptimized className="store-logo" src={logo} alt="" width={48} height={48} /> : <Store size={32} />}<span>{name}</span></div>
    <div className="wallet-qr">
      {qr ? <Image unoptimized src={qr} alt="QR personnel de fidélité" width={768} height={768} /> : <QrCode aria-hidden="true" />}
      <strong>{code || 'Aperçu du QR'}</strong>
    </div>
    <dl className="wallet-details">
      <div><dt>Cadeau</dt><dd>{reward}</dd></div>
      <div><dt>Membre</dt><dd>{first || '—'}</dd></div>
    </dl>
    <div className="wallet-progress">
      <div className="wallet-count"><strong>Mes passages</strong><strong>{count} / {threshold}</strong></div>
      <div className="dots" aria-hidden="true">{Array.from({ length: threshold }, (_, index) => <span key={index} className={index < count ? 'filled' : undefined}>{index < count && <Check size={16} />}</span>)}</div>
      <p>{rewardReady(count, threshold) ? 'Votre cadeau est disponible' : 'Encore ' + remaining + ' passage' + (remaining > 1 ? 's' : '')}</p>
    </div>
  </div>
}
