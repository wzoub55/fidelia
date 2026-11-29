import { NextRequest } from 'next/server'
import { configured, row, rows } from '@/lib/db'
import { walletCard } from '@/lib/public'
import { applePass, googleHasUsers, matchSecret, walletAvailability } from '@/lib/wallet'
const empty = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
type Context = { params: Promise<{ parts: string[] }> }
const passType = () => process.env.APPLE_PASS_TYPE_ID

async function handle(request: NextRequest, { params }: Context) {
  if (!configured() || !walletAvailability().apple) return empty(503)
  const parts = (await params).parts
  const [root, device, path, type, serial] = parts
  if (root === 'log' && parts.length === 1 && request.method === 'POST') return empty(200)
  try {
    if (root === 'passes' && parts.length === 3 && request.method === 'GET') {
      if (device !== passType()) return empty(404)
      const card = await walletCard(path)
      if (!card || !matchSecret(request.headers.get('authorization') ?? '', 'ApplePass ' + card.apple_token)) return empty(401)
      const updated = new Date(card.updated_at)
      const date = request.headers.get('if-modified-since')
      if (date && updated.getTime() < Date.parse(date)) return empty(304)
      return new Response(Uint8Array.from(await applePass(card)), { headers: { 'Content-Type': 'application/vnd.apple.pkpass', 'Last-Modified': updated.toUTCString(), 'Cache-Control': 'private, no-cache' } })
    }
    if (root !== 'devices' || path !== 'registrations' || type !== passType() || !device || device.length > 255) return empty(404)
    if (parts.length === 4 && request.method === 'GET') {
      const raw = request.nextUrl.searchParams.get('passesUpdatedSince') ?? '0'
      if (!/^\d{1,15}$/.test(raw)) return empty(400)
      const tags = await rows<{ card_id: string; wallet_tag: number }>('select r.card_id,c.wallet_tag from fidelia.wallet_registrations r join fidelia.cards c on c.id=r.card_id where r.device_id=$1 and c.wallet_tag>$2 limit 1000', [device, Number(raw)])
      if (!tags.length) return empty(204)
      return Response.json({ serialNumbers: tags.map(item => item.card_id), lastUpdated: String(Math.max(...tags.map(item => item.wallet_tag))) }, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (parts.length !== 5) return empty(404)
    const card = await walletCard(serial)
    if (!card || !matchSecret(request.headers.get('authorization') ?? '', 'ApplePass ' + card.apple_token)) return empty(401)
    if (request.method === 'DELETE') {
      await rows('delete from fidelia.wallet_registrations where device_id=$1 and card_id=$2', [device, card.id])
      if (!walletAvailability().googlePublic || !(await googleHasUsers(card.id))) {
        await rows('update fidelia.cards set wallet_added_at=null where id=$1 and not exists(select 1 from fidelia.wallet_registrations where card_id=$1)', [card.id])
      }
      return empty(200)
    }
    if (request.method === 'POST') {
      const value = (await request.json().catch(() => ({}))).pushToken
      if (typeof value !== 'string' || !/^[a-z0-9]{16,250}$/i.test(value)) return empty(400)
      const prior = await row('select 1 from fidelia.wallet_registrations where device_id=$1 and card_id=$2', [device, card.id])
      await rows('insert into fidelia.wallet_registrations(device_id,card_id,shop_id,push_token) values($1,$2,$3,$4) on conflict(device_id,card_id) do update set push_token=excluded.push_token', [device, card.id, card.shop_id, value])
      await rows('update fidelia.cards set wallet_added_at=coalesce(wallet_added_at,now()) where id=$1', [card.id])
      return empty(prior ? 200 : 201)
    }
    return empty(405)
  } catch { return empty(500) }
}
export { handle as GET, handle as POST, handle as DELETE }
