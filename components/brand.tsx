import Image from 'next/image'
import { Sparkles, type LucideIcon } from 'lucide-react'
export function Brand() {
  return <div className="brand"><Image unoptimized src="/mark.svg" alt="" width="38" height="38" /><div><Image unoptimized className="brand-wordmark" src="/rudia-wordmark.svg" alt="Rudia" width="89" height="29" /><small>ESPACE COMMERÇANT</small></div></div>
}
export function Empty({ icon: Icon = Sparkles, title, text }: { icon?: LucideIcon; title: string; text: string }) {
  return <div className="empty"><span><Icon size={20} /></span><strong>{title}</strong><p>{text}</p></div>
}
