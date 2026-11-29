import { expect, test } from '@playwright/test'

test.beforeEach(() => {
  if (!(process.env.RUDIA_E2E_URL ?? process.env.FIDELIA_E2E_URL)) throw new Error('Indiquez l’URL du serveur Rudia existant dans RUDIA_E2E_URL.')
})

test('Le tarif de lancement indique le plafond et ne propose aucun achat', async ({ page }) => {
  await page.goto('/tarifs')
  await expect(page.getByRole('heading', { name: 'Gratuit jusqu’à 50 clients actifs par commerce' })).toBeVisible()
  await expect(page.getByText(/Les clients déjà inscrits continuent/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'contactez-nous' })).toHaveAttribute('href', '/aide')
  await expect(page.getByRole('button', { name: /souscrire|acheter|payer/i })).toHaveCount(0)
})

test('Accueil commerçant et entrée de connexion', async ({ page }) => {
  const response = await page.goto('/')
  expect(response?.headers()['content-security-policy']).toContain("'strict-dynamic'")
  await expect(page.getByRole('heading', { name: 'Donnez envie de revenir.' })).toBeVisible()
  await page.getByRole('button', { name: 'Créer mon programme' }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Adresse e-mail' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Recevoir un code' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Créer mon programme' }).first()).toBeFocused()
})

test('Démonstration de la carte et aide à l’installation', async ({ page }) => {
  await page.addInitScript(() => window.addEventListener('beforeinstallprompt', event => event.stopImmediatePropagation()))
  await page.goto('/')
  await page.getByRole('button', { name: '+ 1 passage' }).click()
  await expect(page.getByText('4 sur 5 passages')).toBeVisible()
  await page.getByRole('button', { name: '+ 1 passage' }).click()
  await expect(page.getByText('Cadeau débloqué !')).toBeVisible()
  await page.getByRole('button', { name: 'Rejouer' }).click()
  await expect(page.getByText('3 sur 5 passages')).toBeVisible()
  const install = page.getByRole('button', { name: 'Installer la caisse' })
  await expect(install.locator('img[src="/android-platform.svg"]')).toBeVisible()
  await expect(install.locator('img[src="/apple-platform.svg"]')).toBeVisible()
  await install.click()
  const instructions = page.getByRole('dialog', { name: 'Installer Rudia' })
  await expect(instructions.getByText('iOS · iPhone ou iPad')).toBeVisible()
  await expect(instructions.getByText('Android', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('Invitation native à installer Rudia quand le navigateur la fournit', async ({ page }) => {
  await page.addInitScript(() => window.addEventListener('beforeinstallprompt', event => {
    if (event.isTrusted) event.stopImmediatePropagation()
  }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Installer la caisse' }).click()
  await expect(page.getByRole('dialog', { name: 'Installer Rudia' })).toBeVisible()
  await page.getByRole('button', { name: 'Compris' }).click()
  await page.evaluate(() => {
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => Promise.resolve(),
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    }))
  })
  await page.getByRole('button', { name: 'Installer la caisse' }).click()
  await expect(page.getByRole('button', { name: 'Application installée' })).toBeVisible()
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

test('Aide publique, FAQ Wallet et contact accessibles sans compte', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'FAQ et contact' }).click()
  await expect(page).toHaveURL(/\/aide$/)
  await expect(page.getByRole('heading', { name: 'Aide Rudia' })).toBeVisible()
  await page.getByText('Comment ajouter ma carte à Apple Wallet ou Google Wallet', { exact: false }).click()
  await expect(page.getByText('Ouvrez votre carte sur votre téléphone', { exact: false })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Contact', exact: true })).toBeVisible()
})

test('Affichette d’un commerce existant sans inscription', async ({ page, request }) => {
  const slug = process.env.RUDIA_E2E_PUBLIC_SHOP ?? process.env.FIDELIA_E2E_PUBLIC_SHOP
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

test.describe('Inscription isolée', () => {
  test.use({ serviceWorkers: 'block' })

  test('Inscription différée conserve les champs et propose une reprise', async ({ page }) => {
    const slug = process.env.RUDIA_E2E_PUBLIC_SHOP ?? process.env.FIDELIA_E2E_PUBLIC_SHOP
    test.skip(!slug, 'Un établissement public est requis.')
    // Le POST est toujours intercepté et ne parvient jamais à la base.
    await page.route('**/api/membre/demande', route => route.fulfill({
      json: { location: '/inscription/' + slug + '?error=busy' },
    }))
    await page.goto('/inscription/' + slug)
    await page.getByLabel('Prénom', { exact: true }).fill('Camille')
    await page.getByLabel('Adresse e-mail', { exact: true }).fill('client@example.invalid')
    await page.getByRole('button', { name: 'Créer ma carte' }).click()
    await expect(page.locator('form').getByRole('alert')).toContainText('différée')
    await expect(page.getByLabel('Prénom', { exact: true })).toHaveValue('Camille')
  })

})

test('Aide et conditions accessibles sur petit téléphone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'FAQ et contact' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('link', { name: 'Tarifs', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tarifs commerçants' })).toBeVisible()
  await page.getByRole('link', { name: 'Conditions commerçants' }).click()
  await expect(page.getByRole('heading', { name: 'Conditions commerçants' })).toBeVisible()
})
