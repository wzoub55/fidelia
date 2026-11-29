import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function maintenanceDir() {
  return process.env.RUDIA_MAINTENANCE_DIR || '/var/lib/rudia-maintenance'
}

export function readWindow() {
  try {
    const value = JSON.parse(readFileSync(join(maintenanceDir(), 'window.json'), 'utf8'))
    if (!value.id || !Number.isFinite(Date.parse(value.start)) || !(Date.parse(value.end) > Date.parse(value.start))) throw Error()
    return value
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw new Error('État de maintenance illisible.')
  }
}
export function activeWindow(now = Date.now()) {
  try {
    const window = readWindow()
    return window && Date.parse(window.start) <= now ? window : null
  } catch {
    return { end: null }
  }
}
