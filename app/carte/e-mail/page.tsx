import { MailCheck } from 'lucide-react'
import { PublicLayout } from '@/components/public-layout'
export default function CheckEmail() {
  return <PublicLayout><section className="panel public-panel"><div className="feature-icon purple"><MailCheck size={22} /></div><h1 style={{ marginTop: 12 }}>Consultez vos e-mails</h1><p className="muted">Si la demande peut être traitée, vous recevrez un lien valable 20 minutes. Pensez à vérifier vos courriers indésirables.</p></section></PublicLayout>
}
