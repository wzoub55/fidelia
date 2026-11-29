import { spawn } from 'node:child_process'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'

const marker = '/var/lib/rudia-proof/last-success'
const hour = Number(process.env.BACKUP_HOUR_UTC ?? 2)
if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw Error('BACKUP_HOUR_UTC doit être un entier entre 0 et 23.')
async function lastSuccess() {
  try { return Number(await readFile(marker, 'utf8')) } catch (error) { if (error.code === 'ENOENT') return 0; throw error }
}
if (process.argv.includes('--health')) {
  process.exit(await lastSuccess() > Date.now() - 26 * 3600000 ? 0 : 1)
}
while (true) {
  const due = new Date()
  due.setUTCHours(hour, 0, 0, 0)
  if (+due > Date.now()) due.setUTCDate(due.getUTCDate() - 1)
  if (await lastSuccess() < +due) {
    const child = spawn(process.execPath, ['scripts/recovery.mjs', 'cycle'], { stdio: 'inherit' })
    const status = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve) })
    if (status !== 0) {
      console.error('Échec de sauvegarde ou de restauration. Nouvelle tentative dans une heure.')
      await sleep(3600000)
      continue
    }
    await writeFile(marker + '.tmp', String(Date.now()))
    await rename(marker + '.tmp', marker)
  }
  await sleep(60000)
}
