import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { after, beforeEach, test } from 'node:test'

const moduleUrl = source => 'data:text/javascript,' + encodeURIComponent(source)
const fixtureUrl = moduleUrl(`
  export const state = {}
  export const calls = []
  export const client = { query: async (sql, args) => {
    calls.push({ name: 'query', sql, args })
    return { rows: [{ id: state.user.id }] }
  } }
  export const configured = () => true
  export const currentUser = () => state.user
  export const inTransaction = work => work(client)
  export const row = async (sql, args, runner) => {
    if (sql.includes('platform_admins')) return state.admin ? { admin: true } : null
    if (sql.startsWith('select st.role,st.paper,st.marketing,s.name')) return state.staff
    if (sql.startsWith('update fidelia.shops s set')) {
      calls.push({ name: 'updateProfile', sql, args, runner })
      return { id: args[0], name: args[11] ?? 'Le Fournil', category: args[12] ?? null, slug: 'le-fournil' }
    }
    return null
  }
  export const rows = async (sql, args, runner) => {
    if (sql.includes('insert into fidelia.wallet_jobs')) calls.push({ name: 'queueWallet', args, runner })
    return sql.includes('from fidelia.staff st') ? state.access : []
  }
  export const rpc = async () => []
  export const rpcValue = async (name, args, runner) => {
    if (name === 'create_fidelia_shop') {
      calls.push({ name, args, runner })
      state.allowed = false
      return 'created-shop'
    }
    return null
  }
  export const canCreateShop = async (actor, email, runner) => {
    calls.push({ name: 'eligibility', actor, email, runner })
    return state.allowed
  }
  export const features = () => ({})
  export const notices = () => ({ unread: 0 })
  export const shopPlan = () => ({})
  export const cardSql = () => ''
  export const movementSql = () => ''
  export const mailEnabled = () => false
  export const staffMemberAction = () => undefined
  export const shopColumns = 's.id,s.name'
` + [
  'asUser', 'origin', 'consumeCode', 'legacySessionCookie', 'requestLogin', 'sessionCookie',
  'loginWithPassword', 'setVerifiedPassword', 'sessionOptions', 'sessionToken', 'markNoticesRead', 'loadCard', 'sendEmail', 'emails',
  'notifyManagers', 'storageEnabled', 'storeLogo', 'billingAction', 'requirePro', 'campaignAction',
  'assistantEnabled', 'draftCampaign', 'monthlyReport', 'hash', 'walletAvailability',
].map(name => 'export const ' + name + ' = undefined').join('\n'))

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server') return nextResolve('next/server.js', context)
    if (specifier === '@/lib/templates' || specifier === '@/lib/staff-response') {
      return nextResolve(new URL('../lib/' + specifier.slice('@/lib/'.length) + '.ts', import.meta.url).href, context)
    }
    if (specifier.startsWith('@/lib/')) return nextResolve(fixtureUrl, context)
    return nextResolve(specifier, context)
  },
})
const { POST } = await import('../app/api/staff/route.ts')
const { state, calls, client } = await import(fixtureUrl)
hooks.deregister()

const previousAdmins = process.env.RUDIA_ADMIN_EMAILS
process.env.RUDIA_ADMIN_EMAILS = 'admin@example.invalid'
after(() => {
  if (previousAdmins === undefined) delete process.env.RUDIA_ADMIN_EMAILS
  else process.env.RUDIA_ADMIN_EMAILS = previousAdmins
})
beforeEach(() => {
  Object.assign(state, { user: { id: 'actor', email: 'staff@example.invalid' }, admin: false, allowed: true, access: [] })
  state.staff = undefined
  calls.length = 0
})
const post = body => POST(new Request('https://example.invalid/api/staff', { method: 'POST', body: JSON.stringify(body) }))
const create = { action: 'create', name: 'Le Fournil', template: 'bakery', timezone: 'Europe/Paris' }

test('Le premier établissement est créé, puis une nouvelle demande du même compte est refusée', async () => {
  const first = await post(create)
  assert.equal(first.status, 200)
  assert.equal((await first.json()).shop, 'created-shop')
  const repeated = await post(create)
  assert.equal(repeated.status, 409)
  assert.deepEqual(calls.map(call => call.name), ['query', 'eligibility', 'create_fidelia_shop', 'query', 'eligibility'])
  for (const call of calls.filter(call => call.name === 'query')) {
    assert.match(call.sql, /for no key update/i)
    assert.deepEqual(call.args, [state.user.id])
  }
  for (const call of calls.filter(call => call.name === 'eligibility')) {
    assert.deepEqual([call.actor, call.email, call.runner], [state.user.id, state.user.email, client])
  }
  assert.equal(calls[2].runner, client)
})

test('Le bootstrap distingue un nouveau compte, un compte suspendu et un administrateur', async () => {
  const bootstrap = async () => (await post({ action: 'bootstrap' })).json()
  let payload = await bootstrap()
  assert.equal(payload.state, 'onboarding')
  assert.equal(payload.canCreateShop, true)

  state.allowed = false
  payload = await bootstrap()
  assert.equal(payload.state, 'suspended')
  assert.equal(payload.canCreateShop, false)

  state.admin = true
  state.user.email = 'admin@example.invalid'
  assert.equal((await bootstrap()).state, 'admin')
})

test('Le bootstrap transmet le droit de création dans le tableau de bord et le choix des établissements', async () => {
  state.allowed = false
  state.access = [{ shop: { id: 'first' }, role: 'manager' }]
  const ready = await (await post({ action: 'bootstrap' })).json()
  assert.equal(ready.state, 'ready')
  assert.equal(ready.canCreateShop, false)

  state.access.push({ shop: { id: 'second' }, role: 'manager' })
  state.allowed = true
  const choice = await (await post({ action: 'bootstrap' })).json()
  assert.equal(choice.state, 'choose')
  assert.equal(choice.canCreateShop, true)
})

test('Seul un administrateur peut provisionner un établissement pour un autre gérant', async () => {
  const provisioning = { ...create, action: 'admin-create', manager: 'gerant@example.invalid' }
  state.allowed = false
  assert.equal((await post(provisioning)).status, 403)
  assert.deepEqual(calls, [])

  state.admin = true
  state.user.email = 'admin@example.invalid'
  assert.equal((await post(provisioning)).status, 200)
  assert.equal(calls.some(call => call.name === 'eligibility'), false)
  const creations = calls.filter(call => call.name === 'create_fidelia_shop')
  assert.equal(creations.length, 1)
  assert.equal(creations[0].args.p_manager_email, provisioning.manager)
})

const profile = {
  action: 'profile-save', shop: '3140148c-08c8-4184-9576-aacf02d7f85e',
  address: '', phone: '', hours: '', website: '', instagram: '', contact_email: '',
  min_interval_minutes: 0, stamps_validity_months: '', reward_validity_days: '',
}

test('Le gérant renomme le commerce et prépare la mise à jour Wallet dans la même transaction', async () => {
  state.staff = { role: 'manager' }
  const response = await post({ ...profile, name: '  Maison du pain  ', category: ' Boulangerie ', slug: 'autre-lien' })
  assert.equal(response.status, 200)
  const { shop } = await response.json()
  assert.equal(shop.name, 'Maison du pain')
  assert.equal(shop.category, 'Boulangerie')
  const update = calls.find(call => call.name === 'updateProfile')
  assert.equal(update.runner, client)
  assert.equal(update.args[0], profile.shop)
  assert.equal(update.args.at(-1), state.user.id)
  assert.doesNotMatch(update.sql.split('returning')[0], /\bslug\s*=/i)
  const wallet = calls.find(call => call.name === 'queueWallet')
  assert.equal(wallet.runner, client)
  assert.deepEqual(wallet.args, [profile.shop])
})

test('Un ancien formulaire ou une activité courte restent compatibles avec la modification des coordonnées', async () => {
  state.staff = { role: 'manager' }
  assert.equal((await post(profile)).status, 200)
  const update = calls.find(call => call.name === 'updateProfile')
  assert.equal(update.args[11], undefined)
  assert.equal(update.args[12], undefined)
  for (const category of ['', 'A']) {
    assert.equal((await post({ ...profile, category })).status, 200)
  }
  assert.equal((await post({ ...profile, name: ' ' })).status, 400)
})

test('Un vendeur ou un compte extérieur ne peut pas modifier le commerce', async () => {
  for (const staff of [{ role: 'seller' }, undefined]) {
    state.staff = staff
    assert.equal((await post({ ...profile, name: 'Autre commerce' })).status, 403)
    assert.deepEqual(calls, [])
  }
})

test('Un nouveau logo exige une autorisation explicite avant son stockage', async () => {
  state.staff = { role: 'manager' }
  const program = { action: 'program', shop: profile.shop, purchase: 'Un repas', reward: 'Un dessert', threshold: 5, color: '#112233', booking: '', timezone: 'Europe/Paris' }
  const response = await post({ ...program, logo: 'data:image/png;base64,YQ==' })
  assert.equal(response.status, 422)
  assert.match((await response.json()).error, /droits sur ce logo/)
  assert.equal((await post({ ...program, logo: '' })).status, 200)
})
