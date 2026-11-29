import { cardInk } from '@/lib/card-contrast'
import Image from 'next/image'
import { Check, Gift, Store } from 'lucide-react'
import { rewardReady } from '@/lib/card-rules'
import type { CSSProperties, ReactNode } from 'react'

export function PublicLayout({ children, shopColor }: { children: ReactNode; shopColor?: string }) {
  if (shopColor) return <main className="public-page shop-public-page" style={{ '--shop-accent': shopColor, '--shop-accent-ink': cardInk(shopColor) } as CSSProperties}><div className="public-wrap">{children}</div></main>
  return <main className="public-page"><div className="public-wrap"><div className="public-header"><Image unoptimized src="/mark.svg" alt="" width="32" height="32" /><Image unoptimized className="brand-wordmark" src="/rudia-wordmark.svg" alt="Rudia" width="74" height="25" /><span>CARTE DE FIDÉLITÉ</span></div>{children}</div></main>
}
export function PassPreview({ name, logo, color, count, threshold, reward, first, qr, code }: { name: string; logo?: string | null; color: string; count: number; threshold: number; reward: string; first?: string; qr?: string; code?: string }) {
  const columns = Math.min(8, Math.ceil((threshold + 1) / (threshold > 4 ? 2 : 1)))
  return <div className="wallet-preview" style={{ '--card-ink': cardInk(color), '--card-color': color, '--columns': columns } as CSSProperties}>
    <div className="wallet-title">{logo ? <Image unoptimized className="store-logo" src={logo} alt="" width={32} height={32} /> : <Store size={20} />}{name}</div>
    <div><strong>{count}/{threshold}</strong><p>{rewardReady(count, threshold) ? 'Votre cadeau est disponible' : 'Tampons acquis'}{first ? ' · ' + first : ''}</p></div>
    <div className="dots" aria-hidden="true">{Array.from({ length: threshold + 1 }, (_, index) => <span key={index} className={index < count || (index === threshold && rewardReady(count, threshold)) ? 'filled' : undefined}>{index === threshold ? <Gift size={16} /> : index < count ? <Check size={16} /> : index + 1}</span>)}</div>
    <p>{reward}</p>
    {qr && <div className="wallet-qr"><Image unoptimized src={qr} alt="QR personnel de fidélité" width="148" height="148" /><strong>{code}</strong></div>}
  </div>
}
