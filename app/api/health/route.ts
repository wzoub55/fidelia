import { configured, row } from '@/lib/db'
import { walletAvailability } from '@/lib/wallet'

// Point de contrôle pour la surveillance (uptime) et le conteneur : base joignable et file Wallet saine.
export async function GET(request: Request) {
  if (!configured()) return Response.json({ ok: false, database: false }, { status: 503 })
  try {
    // Le conteneur peut recevoir du trafic avant le prochain passage du planificateur.
    if (new URL(request.url).searchParams.get('probe') === 'readiness') {
      await row('select 1')
      return Response.json({ ok: true, database: true }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const data = await row<{ wallet: number; oldest: string | null; heartbeat: string | null }>(`select count(*) as wallet,min(next_at) as oldest,
      (select updated_at from fidelia.settings where key='jobs_heartbeat') as heartbeat from fidelia.wallet_jobs`)
    const wallet = walletAvailability()
    const late = (wallet.apple || wallet.googlePublic) && Boolean(data?.oldest && Date.now() - new Date(data.oldest).getTime() > 30 * 60000)
    const jobsLate = process.env.JOBS_EXPECTED === 'true' && (!data?.heartbeat || Date.now() - new Date(data.heartbeat).getTime() > 5 * 60000)
    const ok = !late && !jobsLate
    return Response.json({ ok, database: true, walletQueue: data?.wallet ?? 0, walletLate: late, jobsLate }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
  } catch { return Response.json({ ok: false, database: false }, { status: 503 }) }
}
