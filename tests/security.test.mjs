import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import sharp from 'sharp'

const moduleUrl = source => 'data:text/javascript,' + encodeURIComponent(source)
const dbUrl = moduleUrl(`
  export const calls = []
  export const state = { recorded: true, allowed: true }
  export const client = { query: async (sql, args) => calls.push({ name: 'lock', args }) }
  export const inTransaction = async work => work(client)
  export const configured = () => true
  export const origin = () => 'https://example.invalid'
  export const row = async sql => sql.includes('api_key_hash')
    ? { id: 'shop' }
    : { is_demo: true }
  export async function rpc(name, args, runner) {
    calls.push({ name, args, runner })
  }
  export async function rpcValue(name, args, runner) {
    await rpc(name, args, runner)
    if (name === 'fidelia_stripe') return state.recorded
    if (name === 'fidelia_rate') return state.allowed
    if (name === 'fidelia_pos') return { version: 7 }
  }
`)
const mocks = new Map([
  ['server-only', moduleUrl('export {}')],
  ['./db', dbUrl],
  ['@/lib/db', dbUrl],
  ['@/lib/billing', new URL('../lib/billing.ts', import.meta.url).href],
  ['@/lib/public', moduleUrl('export const hash = value => value')],
])
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(mocks.get(specifier) ?? specifier, context)
  },
})
const { applyStripe } = await import('../lib/billing.ts')
const { POST: postPassage } = await import('../app/api/caisse/v1/passages/route.ts')
const { calls, state, client } = await import(dbUrl)
const { limitPublicImages, renderedPublicImage } = await import('../lib/public-images.ts')
const { storeLogo } = await import('../lib/storage.ts')
hooks.deregister()

test('Stripe réconcilie les factures payées et les échecs dans une transaction', async t => {
  const price = process.env.STRIPE_PRICE_ID
  process.env.STRIPE_PRICE_ID = 'price_essentiel'
  t.after(() => {
    if (price === undefined) delete process.env.STRIPE_PRICE_ID
    else process.env.STRIPE_PRICE_ID = price
  })

  const invoice = { parent: { subscription_details: { subscription: 'sub_test' } } }
  const event = (type, id) => ({ type, id, created: 100, data: { object: invoice } })
  let paid = true
  const stripe = { subscriptions: { async retrieve(id) {
    assert.equal(id, 'sub_test')
    assert.equal(calls.at(-1).name, 'lock')
    return {
      id, metadata: { shop: 'shop' }, customer: 'cus_test',
      status: paid ? 'active' : 'past_due',
      latest_invoice: { status: paid ? 'paid' : 'open' },
      items: { data: [{ price: { id: 'price_essentiel' }, current_period_end: 200 }] },
    }
  } } }

  calls.length = 0
  await applyStripe(stripe, event('invoice.paid', 'evt_paid'))
  assert.deepEqual(calls.map(call => call.name), ['lock', 'fidelia_stripe', 'fidelia_stripe_plan'])
  assert.equal(calls[1].args.p_until, new Date(200000).toISOString())
  assert.equal(calls[1].runner, client)
  assert.equal(calls[2].runner, client)

  calls.length = 0
  paid = false
  await applyStripe(stripe, event('invoice.payment_failed', 'evt_failed'))
  assert.equal(calls[1].args.p_status, 'past_due')
  assert.equal(calls[1].args.p_until, null)

  calls.length = 0
  state.recorded = false
  await applyStripe(stripe, event('invoice.payment_failed', 'evt_failed'))
  assert.deepEqual(calls.map(call => call.name), ['lock', 'fidelia_stripe'])
  state.recorded = true
})

test('La caisse exige une clé stable et reconnaît les QR déjà distribués', async () => {
  const key = '50c195ec-ab47-4a86-8e1a-2cba67c5cc86'
  const request = (body, keyPrefix = 'rud') => new Request('https://example.invalid/api/caisse/v1/passages', {
    method: 'POST', headers: { authorization: 'Bearer ' + keyPrefix + '_' + 'a'.repeat(32) },
    body: JSON.stringify(body),
  })

  calls.length = 0
  assert.equal((await postPassage(request({ card: 'rudia:card-token' }))).status, 400)
  assert.deepEqual(calls, [])

  for (const prefix of ['rudia', 'fidelia']) {
    const res = await postPassage(request({ card: prefix + ':card-token', idempotency_key: key }, prefix === 'rudia' ? 'rud' : 'fid'))
    assert.equal(res.status, 200)
  }
  const operations = calls.filter(call => call.name === 'fidelia_pos')
  assert.deepEqual(operations.map(({ args }) => [args.p_lookup, args.p_key]), [
    ['card-token', key], ['card-token', key],
  ])

  calls.length = 0
  state.allowed = false
  const limited = await postPassage(request({ card: 'rudia:card-token', idempotency_key: key }))
  state.allowed = true
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('retry-after'), '60')
  assert.deepEqual(calls.map(call => call.name), ['fidelia_rate'])
})


test('Les rendus publics sont partagés, revalidés et limités', async () => {
  const url = 'https://example.invalid/affiche/test/image'
  const first = new Request(url)
  const alternate = new Request(url + '?ignored=1')
  const identity = ['poster', 'cache-test']
  let rendered = 0
  const draw = async () => {
    rendered += 1
    return Buffer.from('PNG')
  }

  const [initial, repeated] = await Promise.all([
    renderedPublicImage(first, identity, draw), renderedPublicImage(alternate, identity, draw),
  ])
  assert.equal(rendered, 1)
  assert.equal(await repeated.text(), 'PNG')
  assert.match(initial.headers.get('cache-control'), /s-maxage/)
  const validation = new Request(url, { headers: { 'if-none-match': initial.headers.get('etag') } })
  assert.equal((await renderedPublicImage(validation, identity, draw)).status, 304)
  assert.equal(rendered, 1)
  await renderedPublicImage(first, [...identity, 'programme modifié'], draw)
  assert.equal(rendered, 2)

  let unblock
  const gate = new Promise(resolve => { unblock = resolve })
  const renders = Array.from({ length: 8 }, (_, index) =>
    renderedPublicImage(first, ['busy', index], async () => { await gate; return Buffer.from('PNG') }))
  try {
    assert.equal((await renderedPublicImage(first, ['overflow'], draw)).status, 503)
  } finally {
    unblock()
    await Promise.all(renders)
  }

  const request = new Request(url, { headers: { 'x-forwarded-for': '192.0.2.10' } })
  for (let index = 0; index < 30; index++) assert.equal(limitPublicImages(request, 'poster'), undefined)
  assert.equal(limitPublicImages(request, 'poster').status, 429)
  assert.equal(limitPublicImages(request, 'wallet'), undefined)
})

test('Le stockage refuse les logos mal déclarés et normalise les images valides', async t => {
  const bucket = process.env.R2_BUCKET_NAME
  delete process.env.R2_BUCKET_NAME
  t.after(() => { if (bucket !== undefined) process.env.R2_BUCKET_NAME = bucket })
  const png = await sharp({ create: { width: 2, height: 2, channels: 4, background: '#ff6600' } }).png().toBuffer()
  const raw = png.toString('base64')
  await assert.rejects(storeLogo('shop', 'data:image/jpeg;base64,' + raw), /format du logo/)
  await assert.rejects(storeLogo('shop', 'data:image/png;base64,' + raw.slice(0, 20)), /format et les dimensions/)
  const stored = await storeLogo('shop', 'data:image/png;base64,' + raw)
  assert.match(stored, /^data:image\/webp;base64,/)
  assert.equal((await sharp(Buffer.from(stored.split(',')[1], 'base64')).metadata()).format, 'webp')
})
