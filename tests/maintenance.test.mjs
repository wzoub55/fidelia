import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { activeWindow } from '../scripts/maintenance-state.mjs'

test('La fenêtre refuse les conflits et reste fermée après la fin prévisionnelle', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'rudia-window-test-'))
  const original = process.env.RUDIA_MAINTENANCE_DIR
  process.env.RUDIA_MAINTENANCE_DIR = dir
  const command = (...args) => execFileSync(process.execPath, ['scripts/maintenance.mjs', ...args], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] })
  try {
    assert.equal(activeWindow(), null)
    const start = new Date(Date.now() + 600000).toISOString()
    const end = new Date(Date.now() + 900000).toISOString()
    const { id } = JSON.parse(command('plan', start, end))
    assert.equal(activeWindow(), null)
    assert.equal(activeWindow(Date.parse(start)).id, id)
    assert.equal(activeWindow(Date.parse(end) + 1).id, id)
    assert.throws(() => command('plan', start, end))
    assert.throws(() => command('end', id))
    assert.throws(() => command('cancel', 'incorrect'))
    command('cancel', id)
    assert.equal(activeWindow(), null)
    await writeFile(join(dir,'window.json'), '{')
    assert.deepEqual(activeWindow(), { end: null })
    await writeFile(join(dir,'window.json'), JSON.stringify({ id, start:'2021-01-01T10:00Z', end:'2021-01-01T11:00Z' }))
    assert.throws(() => command('cancel', id))
    command('end', id)
    await assert.rejects(readFile(join(dir,'window.json')), { code: 'ENOENT' })
  } finally {
    if (original === undefined) delete process.env.RUDIA_MAINTENANCE_DIR
    else process.env.RUDIA_MAINTENANCE_DIR = original
    await rm(dir, { recursive: true, force: true })
  }
})
