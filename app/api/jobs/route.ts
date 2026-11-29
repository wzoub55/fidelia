import { configured, rows, rpcValue } from '@/lib/db'
import { matchSecret, runWalletJobs } from '@/lib/wallet'
import { runAutomations, runCampaignJobs } from '@/lib/campaigns'
import { runManagerNotices } from '@/lib/notify'

export const maxDuration = 120
export async function POST(request: Request) {
  if (!configured() || !process.env.JOBS_SECRET || process.env.JOBS_SECRET.length < 32) return new Response(null, { status: 503 })
  if (!matchSecret(request.headers.get('authorization') ?? '', 'Bearer ' + process.env.JOBS_SECRET)) return new Response(null, { status: 401 })
  // Les automatisations alimentent les files Wallet et e-mail avant leur traitement.
  const automations = await Promise.allSettled([runAutomations(), rpcValue('fidelia_expire_wallet_messages'), rpcValue('fidelia_purge_unverified')])
  const result = await Promise.allSettled([runWalletJobs(), runCampaignJobs(), runManagerNotices(),
    rows("delete from fidelia.member_requests where created_at<now()-interval '24 hours'"),
    rows("delete from fidelia.delivery_signals where received_at<now()-interval '30 days'"),
    rows("delete from fidelia.login_tokens where created_at<now()-interval '24 hours'")])
  const failed = [...automations, ...result].filter(item => item.status === 'rejected')
  for (const item of failed) console.error((item as PromiseRejectedResult).reason)
  return Response.json({
    automations: automations[0].status === 'fulfilled' ? automations[0].value : null,
    wallet: result[0].status === 'fulfilled' ? result[0].value.filter(Boolean).length : null,
    campaigns: result[1].status === 'fulfilled' ? result[1].value.filter(Boolean).length : null,
    notices: result[2].status === 'fulfilled' ? result[2].value : null,
  }, { status: failed.length ? 500 : 200 })
}
