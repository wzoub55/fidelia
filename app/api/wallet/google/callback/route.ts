import { configured, row, rows } from '@/lib/db'
import { googleHasUsers, markWalletAdded, walletAvailability } from '@/lib/wallet'

// Rappel Google Wallet (enregistrement ou suppression d’une carte).
// Le contenu n’est pas considéré comme fiable : l’état réel est relu auprès de l’API Google (hasUsers).
export async function POST(request: Request) {
  if (!configured() || !walletAvailability().googlePublic) return new Response(null, { status: 503 })
  const body = await request.json().catch(() => null) as { signedMessage?: string } | null
  let objectId = ''
  try { objectId = JSON.parse(body?.signedMessage ?? '{}').objectId ?? '' } catch { /* corps illisible */ }
  const card = /\.card_([0-9a-f-]{36})$/i.exec(objectId)?.[1]
  if (!card || !(await row('select 1 from fidelia.cards where id=$1', [card]))) return new Response(null, { status: 204 })
  try {
    if (await googleHasUsers(card)) await markWalletAdded(card)
    // Retirée de Google Wallet et aucun iPhone enregistré : la carte n’est plus joignable par notification.
    else await rows('update fidelia.cards set wallet_added_at=null where id=$1 and not exists(select 1 from fidelia.wallet_registrations r where r.card_id=$1)', [card])
    return new Response(null, { status: 200 })
  } catch { return new Response(null, { status: 500 }) }
}
