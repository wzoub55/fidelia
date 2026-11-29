import { setTimeout as wait } from 'node:timers/promises'
import { runJobs } from './jobs.mjs'

let stopping = false
const controller = new AbortController()
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => { stopping = true; controller.abort() })
}

while (!stopping) {
  const started = Date.now()
  try {
    console.log(await runJobs(controller.signal))
  } catch (error) {
    if (!stopping) console.error(JSON.stringify({ severity: 'error', event: 'fidelia.jobs_failure', message: error.message }))
  }
  if (!stopping) await wait(Math.max(1000, 60000 - (Date.now() - started)), undefined, { signal: controller.signal }).catch(() => {})
}
