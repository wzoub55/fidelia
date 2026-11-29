import { expect, test } from '@playwright/test'

test.beforeEach(() => {
  if (!process.env.FIDELIA_E2E_URL) throw new Error('Indiquez l’URL du serveur Rudia existant dans FIDELIA_E2E_URL.')
})

test('Accueil commerçant et entrée de connexion', async ({ page }) => {
  const response = await page.goto('/')
  expect(response?.headers()['content-security-policy']).toContain("'strict-dynamic'")
  await expect(page.getByRole('heading', { name: 'Une carte de fidélité pour votre commerce' })).toBeVisible()
  await page.getByRole('button', { name: 'Commencer ou me connecter' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Adresse e-mail' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Recevoir un code' })).toBeVisible()
})

test('Contrôle de santé et raccourci de carte', async ({ request }) => {
  const health = await request.get('/api/health')
  expect(health.status()).toBe(200)
  expect(await health.json()).toMatchObject({ ok: true, database: true, jobsLate: false })
  const card = '/carte/00000000-0000-4000-8000-000000000001'
  const response = await request.get(card + '/manifest.webmanifest')
  expect(response.status()).toBe(200)
  expect(await response.json()).toMatchObject({ id: card, start_url: card, display: 'standalone' })
})

test('Affichette d’un commerce existant sans inscription', async ({ page, request }) => {
  const slug = process.env.FIDELIA_E2E_PUBLIC_SHOP
  test.skip(!slug, 'Aucun slug public de commerce fourni.')
  await page.goto('/affiche/' + slug)
  const link = page.getByRole('link', { name: 'Télécharger l’affiche (image A5)' })
  await expect(link).toBeVisible()
  const path = await link.getAttribute('href')
  expect(path).toBeTruthy()
  const file = await request.get(path!)
  expect(file.status()).toBe(200)
  expect(file.headers()['content-type']).toContain('image/png')
  expect((await file.body()).subarray(0, 8)).toEqual(Buffer.from('89504e470d0a1a0a', 'hex'))
})
