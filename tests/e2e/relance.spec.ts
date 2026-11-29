import { expect, test } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

test('Relancer les absents conserve le segment au devis sur les deux canaux', async ({ page }) => {
  const shop = { id: 'boutique', name: 'Boutique', timezone: 'Europe/Paris', happy_hours: [] }
  const access = [{ shop, role: 'manager', marketing: true }]
  await page.route('**/api/staff', async route => {
    const input = route.request().postDataJSON()
    switch (input.action) {
      case 'bootstrap':
        return route.fulfill({ json: { state: 'ready', access, dashboard: {
          shop, access, members: [], movement: [], email: 'gerant@example.invalid',
          plan: { pro: true }, features: { apple: true, email: true },
          metrics: { absent: 3, eligible: 0, week: [] },
          insights: { days: 30, top: [], visits: 0, withAmount: 0 },
        } } })
      case 'campaign-list':
        return route.fulfill({ json: { campaigns: [], scheduled: [], breakdown: [], returns: [], wallet: true, email: true } })
      case 'automations':
        return route.fulfill({ json: { automations: [], runs: [], hour: 10 } })
      case 'campaign-quote':
        expect(input.segment).toBe('absent')
        expect(input.days).toBe('45')
        return route.fulfill({ json: { count: 3, sample: input.message, signature: 'simulation' } })
      default:
        return route.abort()
    }
  })
  const form = page.getByRole('form', { name: 'Préparer un message' })
  await page.goto('/?vue=activite')
  await page.getByRole('button', { name: /clients absents/ }).click()
  await expect(form.getByRole('combobox', { name: 'Audience' })).toHaveValue('absent')
  await form.getByRole('combobox', { name: 'Canal' }).selectOption('email')
  await expect(form.getByRole('combobox', { name: 'Audience' })).toHaveValue('absent')
  await form.getByLabel('Objet de l’e-mail').fill('Des nouvelles')
  await form.getByLabel('Message', { exact: true }).fill('Retrouvez votre commerce.')
  await page.getByRole('button', { name: /Calculer et prévisualiser/ }).click()
  await expect(page.getByRole('heading', { name: '3 destinataires éligibles' })).toBeVisible()
  await expect(page.getByText('Habitués absents · 45 jours')).toBeVisible()
})
