import { configured, row } from '@/lib/db'
import { appleCertificateHealth, walletAvailability } from '@/lib/wallet'

// Point de contrôle pour la surveillance (uptime) et le conteneur : base joignable et file Wallet saine.
export async function GET(request: Request) {
  if (!configured()) return Response.json({ ok: false, database: false }, { status: 503 })
  try {
    // Le conteneur peut recevoir du trafic avant le prochain passage du planificateur.
    if (new URL(request.url).searchParams.get('probe') === 'readiness') {
      await row('select 1')
      return Response.json({ ok: true, database: true }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const data = await row<{ wallet: number; failed: number; oldest: string | null; heartbeat: string | null }>(`select count(*) filter (where failed_at is null) as wallet,
      count(*) filter (where failed_at is not null) as failed,min(next_at) filter (where failed_at is null) as oldest,
      (select updated_at from fidelia.settings where key='jobs_heartbeat') as heartbeat from fidelia.wallet_jobs`)
    const wallet = walletAvailability()
    const late = (wallet.apple || wallet.googlePublic) && Boolean(data?.oldest && Date.now() - new Date(data.oldest).getTime() > 30 * 60000)
    const jobsLate = process.env.JOBS_EXPECTED === 'true' && (!data?.heartbeat || Date.now() - new Date(data.heartbeat).getTime() > 5 * 60000)
    const appleCertificate = appleCertificateHealth()
    const walletFailed = data?.failed ?? 0
    const certificateAlert = appleCertificate !== 'valid' && appleCertificate !== 'unconfigured'
    const ok = !late && !jobsLate && !certificateAlert && !((wallet.apple || wallet.googlePublic) && walletFailed > 0)
    return Response.json({ ok, database: true, walletQueue: data?.wallet ?? 0, walletLate: late, walletFailed, jobsLate, appleCertificate }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
    if (code === '42703' || code === '42P01') return Response.json({ ok: false, database: true, schemaReady: false }, { status: 503 })
    return Response.json({ ok: false, database: false }, { status: 503 })
  }
}
