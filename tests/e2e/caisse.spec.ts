import { expect, test } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

test('Une confirmation perdue est reprise après rechargement avec la même clé', async ({ page }) => {
  const shop = { id: 'boutique', name: 'Boutique', timezone: 'Europe/Paris', happy_hours: [] }
  const access = [{ shop, role: 'seller' }]
  const card = { id: 'carte', first_name: 'Camille', last_name: '', count: 0, version: 0, code: 'ABC',
    program: { threshold: 1, reward: 'Un café offert' } }
  const keys: string[] = []
  await page.route('**/api/staff', async route => {
    const input = route.request().postDataJSON()
    switch (input.action) {
      case 'bootstrap':
        return route.fulfill({ json: { state: 'ready', access, dashboard: { shop, access, members: [], movement: [],
          email: 'vendeur@example.invalid', plan: { pro: false }, features: {}, metrics: { week: [] } } } })
      case 'card':
        return route.fulfill({ json: { card, history: [] } })
      case 'operate':
        keys.push(input.key)
        if (keys.length === 1) return route.abort()
        return route.fulfill({ json: { card: { ...card, count: 1, version: 1 }, history: [] } })
      case 'pulse': return route.fulfill({ json: { metrics: { week: [] }, movement: [] } })
      default: return route.abort()
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Ouvrir le scanner' }).click()
  await page.getByLabel('Code inscrit sur la carte').fill('ABC')
  await page.getByRole('button', { name: /Retrouver la carte/ }).click()
  await page.getByRole('button', { name: 'Valider le passage' }).click()
  await expect(page.getByRole('button', { name: 'Réessayer la confirmation' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: /Reprendre la carte/ }).click()
  await page.getByRole('button', { name: 'Réessayer la confirmation' }).click()
  await expect(page.getByText(/Cadeau disponible ·/)).toBeVisible()
  expect(keys).toHaveLength(2)
  expect(keys[0]).toBe(keys[1])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Passages à rapprocher' })).toHaveCount(0)
})
