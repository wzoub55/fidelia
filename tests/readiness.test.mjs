import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { parse, parsePlPgSQL } from 'libpg-query'
import { rewardReady, progressLabel, happyMultiplier } from '../lib/card-rules.ts'
import { templates, findTemplate } from '../lib/templates.ts'
import { parseSmsRates, smsSegments } from '../lib/sms.ts'

test('Carte neuve, avant le seuil, cadeau disponible et nouveau cycle', () => {
  assert.equal(rewardReady(0, 9), false)
  assert.equal(progressLabel(0, 9), 'Encore 9 achats payés pour votre cadeau')
  assert.equal(progressLabel(8, 9), 'Encore 1 achat payé pour votre cadeau')
  assert.equal(progressLabel(9, 9), 'Votre cadeau est disponible')
  assert.equal(progressLabel(0, 5), 'Encore 5 achats payés pour votre cadeau')
  assert.equal(rewardReady(1, 1), true)
})

test('SMS GSM, caractères étendus et texte Unicode', () => {
  assert.equal(smsSegments('a'.repeat(160)), 1)
  assert.equal(smsSegments('a'.repeat(161)), 2)
  assert.equal(smsSegments('€'.repeat(80)), 1)
  assert.equal(smsSegments('€'.repeat(81)), 2)
  assert.equal(smsSegments('…'.repeat(70)), 1)
  assert.equal(smsSegments('…'.repeat(71)), 2)
  assert.equal(smsSegments('🎁'.repeat(35)), 1)
  assert.equal(smsSegments('🎁'.repeat(36)), 2)
  assert.equal(smsSegments('🎁'.repeat(67)), 3)
  assert.equal(smsSegments('a'.repeat(152) + '€'.repeat(77)), 3)
})

test('Les zones SMS privilégient l’indicatif le plus précis', () => {
  assert.deepEqual(parseSmsRates('+33:1, +262:5,+262639:7,+44:0,invalid'), [
    { prefix: '+262639', credits: 7 }, { prefix: '+262', credits: 5 }, { prefix: '+33', credits: 1 },
  ])
})

test('Toutes les migrations sont analysables par PostgreSQL et PL/pgSQL', async (context) => {
  const folder = new URL('../db/migrations/', import.meta.url)
  const files = (await readdir(folder)).filter(file => file.endsWith('.sql')).sort()
  assert.ok(files.length > 0)
  for (const file of files) await context.test(file, async () => {
    const source = await readFile(new URL(file, folder), 'utf8')
    const statements = await parse(source)
    assert.ok(statements.stmts.length >= 1)
    await parsePlPgSQL(source)
  })
})

test('Heures bonus : créneau, jour et fuseau du commerce', () => {
  const rules = [{ days: [2], start: '14:00', end: '17:00', multiplier: 2 }, { days: [2], start: '15:00', end: '16:00', multiplier: 3 }]
  // Mardi 1er décembre 2026, 13 h 30 UTC = 14 h 30 à Paris.
  assert.equal(happyMultiplier(rules, new Date('2026-12-01T13:30:00Z'), 'Europe/Paris'), 2)
  assert.equal(happyMultiplier(rules, new Date('2026-12-01T14:30:00Z'), 'Europe/Paris'), 3)
  assert.equal(happyMultiplier(rules, new Date('2026-12-01T16:00:00Z'), 'Europe/Paris'), 1)
  assert.equal(happyMultiplier(rules, new Date('2026-12-02T13:30:00Z'), 'Europe/Paris'), 1)
  assert.equal(happyMultiplier(rules, new Date('2026-12-01T11:30:00Z'), 'Indian/Mayotte'), 2)
})

test('Modèles de programme cohérents', () => {
  assert.ok(templates.length >= 15)
  assert.equal(new Set(templates.map(item => item.id)).size, templates.length)
  for (const item of templates) {
    assert.ok(item.threshold >= 1 && item.threshold <= 30, item.id)
    assert.match(item.color, /^#[0-9a-f]{6}$/i)
    assert.ok(item.purchase.length >= 2 && item.purchase.length <= 100 && item.reward.length >= 2 && item.reward.length <= 100)
  }
  assert.equal(findTemplate('inconnu').id, 'salon')
})
