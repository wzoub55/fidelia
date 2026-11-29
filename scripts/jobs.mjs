import { required } from './config.mjs'
try {
  const response = await fetch(new URL('/api/jobs', required('APP_ORIGIN')), {
    method: 'POST', headers: { Authorization: 'Bearer ' + required('JOBS_SECRET') }, signal: AbortSignal.timeout(120000),
  })
  if (!response.ok) throw new Error('Traitement des files : HTTP ' + response.status)
  console.log(await response.text())
} catch (error) { console.error(error.message); process.exitCode = 1 }
