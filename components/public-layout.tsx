import { Check, Gift, Store } from 'lucide-react'
import { rewardReady } from '@/lib/card-rules'
import type { CSSProperties, ReactNode } from 'react'

export function PublicLayout({ children }: { children: ReactNode }) {
  return <main className="public-page"><div className="public-wrap"><div className="public-header"><img src="/mark.svg" alt="" width="32" height="32" /> fidélia<span>CARTE DE FIDÉLITÉ</span></div>{children}</div></main>
}
export function PassPreview({ name, logo, color, count, threshold, reward, first, qr, code }: { name: string; logo?: string | null; color: string; count: number; threshold: number; reward: string; first?: string; qr?: string; code?: string }) {
  const columns = Math.min(8, Math.ceil((threshold + 1) / (threshold > 4 ? 2 : 1)))
  return <div className="wallet-preview" style={{ '--card-color': color, '--columns': columns } as CSSProperties}>
    <div className="wallet-title">{logo ? <img className="store-logo" src={logo} alt="" /> : <Store size={20} />}{name}</div>
    <div><strong>{count}/{threshold}</strong><p>{rewardReady(count, threshold) ? 'Votre cadeau est disponible' : 'Achats payés'}{first ? ' · ' + first : ''}</p></div>
    <div className="dots" aria-hidden="true">{Array.from({ length: threshold + 1 }, (_, index) => <span key={index} className={index < count || (index === threshold && rewardReady(count, threshold)) ? 'filled' : undefined}>{index === threshold ? <Gift size={16} /> : index < count ? <Check size={16} /> : index + 1}</span>)}</div>
    <p>{reward}</p>
    {qr && <div className="wallet-qr"><img src={qr} alt="QR personnel de fidélité" width="148" height="148" /><strong>{code}</strong></div>}
  </div>
}
