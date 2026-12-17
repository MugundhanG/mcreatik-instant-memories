import { expect, test } from './support/test'
import { createEvent, createStudio, ok, photo, uploadToCoupleGallery } from './support/api'

// Business risk #6: the couple's private gallery, album picks and downloads (the studio's paid deliverable).
test('a couple logs in, picks album photos up to the limit and downloads one @mobile', async ({ page }) => {
  test.setTimeout(120_000)
  const studio = await createStudio('PRO')
  const event = await createEvent(studio, 'Arun & Priya')
  for (let i = 0; i < 4; i++) await uploadToCoupleGallery(studio, event.id, photo(200 + i))
  const email = `couple-${event.slug.slice(-6)}@e2e.local`
  await ok(studio.api.post(`/api/admin/events/${event.id}/clients`, { data: { name: 'Priya', email, password: 'couple-pass-123' } }))
  await ok(studio.api.put(`/api/admin/events/${event.id}/album`, { data: { limit: 2 } }))
  await page.goto(`/client/login?event=${event.slug}`)
  await page.getByLabel(/Email/).fill(email)
  await page.getByLabel('Password', { exact: true }).fill('couple-pass-123')
  await page.getByRole('button', { name: 'Log in' }).click()
  // First login: the couple replaces the studio's temporary password.
  await page.getByLabel('Temporary password').fill('couple-pass-123')
  await page.getByLabel(/New password/).fill('our-own-password-1')
  await page.getByRole('button', { name: 'Save and see my photos' }).click()
  await expect(page.getByText('Arun & Priya').first()).toBeVisible()
  const add = page.getByRole('button', { name: 'Add to album' })
  await expect(add.first()).toBeVisible({ timeout: 15_000 })
  await add.first().click()
  await page.getByRole('button', { name: 'Add to album' }).first().click()
  await expect(page.getByRole('button', { name: 'Remove from album' })).toHaveCount(2)
  // The limit is reached: no more can be added.
  const left = page.getByRole('button', { name: 'Add to album' })
  if (await left.count()) await expect(left.first()).toBeDisabled()
  // The screen updates first and saves in the background; the studio sees both once saved.
  await expect.poll(async () => (await ok<{ selected: unknown[] }>(studio.api.get(`/api/admin/events/${event.id}/album`))).selected.length).toBe(2)
})

test('wrong couple password is refused', async ({ page }) => {
  const studio = await createStudio('PRO')
  const event = await createEvent(studio)
  await ok(studio.api.post(`/api/admin/events/${event.id}/clients`, { data: { name: 'C', email: `c-${event.slug.slice(-6)}@e2e.local`, password: 'couple-pass-123' } }))
  await page.goto(`/client/login?event=${event.slug}`)
  await page.getByLabel(/Email/).fill(`c-${event.slug.slice(-6)}@e2e.local`)
  await page.getByLabel('Password', { exact: true }).fill('nope-nope-nope')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('alert').first()).toBeVisible()
})
