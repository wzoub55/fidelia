import { rows } from '@/lib/db'
import { googlePass, walletAvailability } from '@/lib/wallet'
import { cardAuth, walletCard } from '@/lib/public'
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await cardAuth(id))) return new Response(null, { status: 401 })
  if (!walletAvailability().google) return new Response('Google Wallet indisponible', { status: 503 })
  const card = await walletCard(id)
  if (!card || card.shop.suspended || card.archived_at) return new Response(null, { status: 404 })
  try {
    const location = await googlePass(card)
    // Google ne confirme pas l’enregistrement sans rappel configuré : on retient la demande d’ajout.
    await rows('update fidelia.cards set wallet_added_at=coalesce(wallet_added_at,now()) where id=$1', [card.id])
    return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'private, no-store' } }) }
  catch { return new Response('Impossible de créer cette carte Google Wallet', { status: 502 }) }
}
