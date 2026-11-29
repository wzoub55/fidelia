import assert from 'node:assert/strict'
import test from 'node:test'
import { hashPassword, verifyPassword } from '../lib/staff-password.ts'

test('les mots de passe utilisent des sels distincts et exigent une correspondance exacte', async () => {
  const password = 'une phrase de test avec des espaces'
  const stored = await hashPassword(password)
  assert.notEqual(stored, await hashPassword(password))
  assert.equal(await verifyPassword(password, stored), true)
  assert.equal(await verifyPassword(password + ' ', stored), false)
  assert.equal(await verifyPassword(password, null), false)
  assert.equal(await verifyPassword(password, 'format inconnu'), false)
})
