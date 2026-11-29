import { pathToFileURL } from 'node:url'
import { required } from './config.mjs'

export async function runJobs(shutdown) {
  const timeout = AbortSignal.timeout(120000)
  const response = await fetch(new URL('/api/jobs', process.env.JOBS_ORIGIN || required('APP_ORIGIN')), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + required('JOBS_SECRET') },
    signal: shutdown ? AbortSignal.any([shutdown, timeout]) : timeout,
  })
  if (!response.ok) throw new Error('Traitement des files : HTTP ' + response.status)
  return response.text()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(await runJobs()) }
  catch (error) { console.error(error.message); process.exitCode = 1 }
}
