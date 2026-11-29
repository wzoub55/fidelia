import { applePass, walletAvailability } from '@/lib/wallet'
import { cardAuth, walletCard } from '@/lib/public'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!(await cardAuth(id))) return new Response(null, { status: 401 })
  if (!walletAvailability().apple) return new Response('Apple Wallet indisponible', { status: 503 })
  const card = await walletCard(id)
  if (!card || card.shop.suspended || card.archived_at) return new Response(null, { status: 404 })
  try { return new Response(Uint8Array.from(await applePass(card)), { headers: { 'Content-Type': 'application/vnd.apple.pkpass', 'Content-Disposition': 'attachment; filename="fidelia.pkpass"', 'Cache-Control': 'private, no-store' } }) }
  catch { return new Response('Impossible de signer cette carte', { status: 502 }) }
}
