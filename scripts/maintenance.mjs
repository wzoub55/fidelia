import { mkdir, writeFile, link, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { maintenanceDir, readWindow } from './maintenance-state.mjs'

const [action = 'status', first, second] = process.argv.slice(2)
const dir = maintenanceDir()
const target = join(dir, 'window.json')
if (action === 'status') {
  console.log(JSON.stringify(readWindow()) ?? 'null')
} else {
  if (!['plan','cancel','end'].includes(action)) throw Error('Actions : status, plan DÉBUT FIN, cancel ID, end ID.')
  await mkdir(dir, { recursive: true })
  const lock = join(dir, 'writer.lock')
  await mkdir(lock)
  try {
    const current = readWindow()
    if (action === 'plan') {
      if (current) throw Error('Une fenêtre existe déjà.')
      const date = value => {
        if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value ?? '')) throw Error('Date ISO avec fuseau horaire requise.')
        return new Date(value).toISOString()
      }
      const window = { id: randomUUID(), start: date(first), end: date(second) }
      if (Date.parse(window.start) < Date.now() || window.end <= window.start) throw Error('Le début doit être futur et précéder la fin.')
      const tmp = join(dir, window.id)
      await writeFile(tmp, JSON.stringify(window), { flag: 'wx' })
      try { await link(tmp, target) } finally { await unlink(tmp) }
      console.log(JSON.stringify(window))
    } else {
      if (!current || current.id !== first) throw Error('Identifiant de fenêtre incorrect.')
      if ((Date.now() >= Date.parse(current.start)) !== (action === 'end')) throw Error('Utiliser cancel avant le début ou end après le début.')
      await unlink(target)
      console.log('Fenêtre clôturée.')
    }
  } finally {
    const { rmdir } = await import('node:fs/promises')
    await rmdir(lock)
  }
}
