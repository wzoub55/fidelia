import { expect, test } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

test('Un gérant modifie son commerce et retrouve ses accès vendeur sans pouvoir créer un autre établissement', async ({ page }) => {
  const shop = { id: 'atelier', name: 'L’Atelier', category: 'Boulangerie', timezone: 'Europe/Paris', happy_hours: [], min_interval_minutes: 0 }
  const access = [
    { shop, role: 'manager' },
    { shop: { ...shop, id: 'cafe', name: 'Le Café' }, role: 'seller' },
  ]
  await page.route('**/api/staff', route => {
    const input = route.request().postDataJSON()
    if (input.action === 'profile-save') {
      expect(input.shop).toBe(shop.id)
      shop.name = input.name
      shop.category = input.category
      return route.fulfill({ json: { shop } })
    }
    if (input.action !== 'bootstrap') return route.abort()
    const selected = access.find(item => item.shop.id === input.shop)
    if (!selected) return route.fulfill({ json: { state: 'choose', access, canCreateShop: false } })
    return route.fulfill({ json: { state: 'ready', access, canCreateShop: false, dashboard: {
      shop: selected.shop, access, members: [], movement: [], email: 'equipe@example.invalid',
      metrics: { week: [] }, features: {}, plan: { pro: true },
    } } })
  })
  await page.goto('/')
  const picker = page.getByRole('dialog', { name: 'Choisir un établissement' })
  await expect(picker.getByRole('button', { name: 'Créer un établissement' })).toHaveCount(0)
  await picker.getByRole('button', { name: 'L’Atelier' }).click()
  await expect(page.getByRole('button', { name: 'L’Atelier', exact: true })).toBeVisible()
  const account = page.getByRole('button', { name: 'Compte et établissement' })
  await account.click()
  const menu = page.getByRole('dialog', { name: 'Mon établissement' })
  await expect(menu.getByRole('button', { name: 'Créer un établissement' })).toHaveCount(0)
  await menu.getByRole('button', { name: 'Modifier mon établissement' }).click()
  await expect(page.getByLabel('Nom de l’établissement')).toHaveValue('L’Atelier')
  await page.getByLabel('Nom de l’établissement').fill('Atelier du Pain')
  await page.getByLabel('Activité de l’établissement').fill('Boulangerie artisanale')
  await page.getByRole('button', { name: 'Enregistrer le profil' }).click()
  await expect(page.getByRole('button', { name: 'Atelier du Pain', exact: true })).toBeVisible()
  expect(shop.category).toBe('Boulangerie artisanale')
  await account.click()
  await menu.getByRole('button', { name: 'Le Café' }).click()
  await expect(page.getByRole('button', { name: 'Le Café', exact: true })).toBeVisible()
  await account.click()
  await expect(menu.getByRole('button', { name: 'Modifier mon établissement' })).toHaveCount(0)
  await expect(menu.getByRole('button', { name: 'Créer un établissement' })).toHaveCount(0)
  await page.goto('/?vue=profil')
  await expect(page.getByRole('button', { name: 'Le Café', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Enregistrer le profil' })).toHaveCount(0)
})

test('Un compte suspendu accède au support et peut se déconnecter', async ({ page }) => {
  await page.route('**/api/staff', route => route.fulfill({ json: { state: 'suspended', canCreateShop: false, access: [] } }))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Accès à l’établissement suspendu' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Contacter le support' })).toHaveAttribute('href', '/aide#contact')
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Créer.*établissement/ })).toHaveCount(0)
})

test('La première création se resynchronise si un autre onglet vient de créer le commerce', async ({ page }) => {
  const shop = { id: 'premier', name: 'Au Marché', timezone: 'Europe/Paris', happy_hours: [] }
  const access = [{ shop, role: 'manager' }]
  let alreadyCreated = false
  await page.route('**/api/staff', route => {
    const { action } = route.request().postDataJSON()
    if (action === 'create') {
      alreadyCreated = true
      return route.fulfill({ status: 409, json: { error: 'Votre compte est déjà rattaché à un établissement.' } })
    }
    if (action !== 'bootstrap') return route.abort()
    if (!alreadyCreated) return route.fulfill({ json: { state: 'onboarding', access: [], canCreateShop: true } })
    return route.fulfill({ json: { state: 'ready', access, canCreateShop: false, dashboard: {
      shop, access, members: [], movement: [], email: 'gerant@example.invalid', metrics: { week: [] }, features: {}, plan: { pro: false },
    } } })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Créer mon établissement' }).click()
  await page.getByLabel('Nom de l’établissement').fill(shop.name)
  await page.getByLabel('Activité de l’établissement').fill('Épicerie')
  await page.getByLabel('Achat qui compte').fill('Un achat')
  await page.getByLabel('Récompense').fill('Un café')
  await page.getByRole('button', { name: 'Créer mon espace' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Votre compte est déjà rattaché à un établissement.')
  await page.getByRole('button', { name: 'Compte et établissement' }).click()
  await expect(page.getByRole('button', { name: 'Modifier mon établissement' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Créer un établissement' })).toHaveCount(0)
})
