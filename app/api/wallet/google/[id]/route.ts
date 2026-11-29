import { googlePass, walletAvailability } from '@/lib/wallet'
import { cardAuth, walletCard } from '@/lib/public'
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await cardAuth(id))) return new Response(null, { status: 401 })
  if (!walletAvailability().googlePublic) return new Response('Google Wallet bientôt disponible', { status: 503 })
  const card = await walletCard(id)
  if (!card || card.shop.suspended || card.archived_at) return new Response(null, { status: 404 })
  try {
    const location = await googlePass(card)
    // L’enregistrement est confirmé ensuite par le rappel Google (callbackOptions) ou par la synchronisation (hasUsers).
    return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'private, no-store' } }) }
  catch { return new Response('Impossible de créer cette carte Google Wallet', { status: 502 }) }
}
