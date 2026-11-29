import test from 'node:test'
import assert from 'node:assert/strict'
import { cardInk } from '../lib/card-contrast.ts'

test('Les cartes blanches et les couleurs claires conservent du texte lisible', () => {
  assert.equal(cardInk('#ffffff'), '#000000')
  assert.equal(cardInk('#16a34a'), '#000000')
  assert.equal(cardInk('#1f2937'), '#ffffff')
})
