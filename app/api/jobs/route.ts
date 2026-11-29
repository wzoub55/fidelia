import { configured, rows, rpcValue } from '@/lib/db'
import { matchSecret, runWalletJobs } from '@/lib/wallet'
import { runAutomations, runCampaignJobs, runScheduledCampaigns } from '@/lib/campaigns'
import { runManagerNotices } from '@/lib/notify'

export const maxDuration = 120
// Tâche appelée chaque minute par le planificateur (cron) : POST /api/jobs avec Authorization: Bearer <JOBS_SECRET>.
export async function POST(request: Request) {
  if (!configured() || !process.env.JOBS_SECRET || process.env.JOBS_SECRET.length < 32) return new Response(null, { status: 503 })
  if (!matchSecret(request.headers.get('authorization') ?? '', 'Bearer ' + process.env.JOBS_SECRET)) return new Response(null, { status: 401 })
  // 1. Ce qui alimente les files : relances, expirations, campagnes programmées.
  const first = await Promise.allSettled([
    runAutomations(), rpcValue('fidelia_expire_wallet_messages'), rpcValue('fidelia_purge_unverified'), rpcValue<number>('fidelia_expire_cards'),
    runScheduledCampaigns(),
  ])
  // 2. Le traitement des files et le ménage.
  const second = await Promise.allSettled([runWalletJobs(), runCampaignJobs(), runManagerNotices(),
    rows("delete from fidelia.member_requests where created_at<now()-interval '24 hours'"),
    rows("delete from fidelia.delivery_signals where received_at<now()-interval '30 days'"),
    rows("delete from fidelia.login_tokens where created_at<now()-interval '24 hours'"),
    rows("delete from fidelia.invites where expires_at<now()"),
    rows("delete from fidelia.admin_audit where at<now()-interval '6 months'"),
    rows("delete from fidelia.rate_hits where at<now()-interval '1 day'"),
    rows("delete from fidelia.notices where created_at<now()-interval '90 days'")])
  const failed = [...first, ...second].filter(item => item.status === 'rejected')
  for (const item of failed) console.error((item as PromiseRejectedResult).reason)
  const value = (result: PromiseSettledResult<unknown>) => result.status === 'fulfilled' ? result.value : null
  if (!failed.length) await rows("insert into fidelia.settings(key,value) values('jobs_heartbeat','true'::jsonb) on conflict(key) do update set updated_at=now()")
  return Response.json({
    automations: value(first[0]), expired: value(first[3]), scheduled: value(first[4]),
    wallet: second[0].status === 'fulfilled' ? second[0].value.filter(Boolean).length : null,
    campaigns: second[1].status === 'fulfilled' ? second[1].value.filter(Boolean).length : null,
    notices: value(second[2]),
  }, { status: failed.length ? 500 : 200 })
}
