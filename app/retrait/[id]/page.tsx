import { notFound } from 'next/navigation'
import { z } from 'zod'
import { configured, row } from '@/lib/db'
import { PublicLayout } from '@/components/public-layout'
export const dynamic = 'force-dynamic'

export default async function Withdraw({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const { id } = await params
  const done = (await searchParams).ok === '1'
  if (!configured() || !z.string().uuid().safeParse(id).success) notFound()
  const delivery = await row<{ channel: string }>('select channel from fidelia.deliveries where id=$1', [id])
  if (!delivery) notFound()
  return <PublicLayout><section className="panel public-panel stack"><h1>{done ? 'Préférence enregistrée' : 'Retirer mon accord'}</h1><p>{done ? 'Votre carte et votre progression restent accessibles.' : 'Confirmez le retrait des offres par ' + (delivery.channel === 'sms' ? 'SMS.' : 'e-mail.')}</p>{!done && <form action={'/api/membre/retrait/' + id} method="post"><button className="btn primary">Me désinscrire</button></form>}</section></PublicLayout>
}
