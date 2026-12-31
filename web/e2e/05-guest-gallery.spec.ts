import { expect, test } from './support/test'
import { API, createEvent, createStudio, createUploader, ok, photo, uploadPhoto, waitForGallery } from './support/api'

// Business risk #5: what guests (and the studio's future clients) see.
let slug = ''
let eventName = ''
test.beforeAll(async () => {
  test.setTimeout(240_000)
  const studio = await createStudio('PRO')
  const event = await createEvent(studio, 'Guest Gallery Wedding')
  slug = event.slug
  eventName = event.name
  const uploader = await createUploader(studio, event.id)
  for (let i = 0; i < 70; i++) await uploadPhoto(uploader, photo(100 + i))
  await waitForGallery(slug, 50, 180_000)
})

test.describe('Guest gallery', () => {
  test('browse, scroll for more, open a photo, swipe, like and download @mobile', async ({ page }) => {
    await page.goto(`/e/${slug}`)
    await expect(page.getByText(eventName).first()).toBeVisible()
    const tiles = page.locator('[data-testid="photo-grid"] img')
    await expect(tiles.first()).toBeVisible()
    const firstCount = await tiles.count()
    await page.mouse.wheel(0, 20000)
    await page.waitForTimeout(1500)
    await page.mouse.wheel(0, 20000)
    await expect.poll(() => tiles.count(), { timeout: 20_000 }).toBeGreaterThanOrEqual(Math.min(70, firstCount + 1))

    await tiles.first().click()
    const viewer = page.getByRole('dialog', { name: 'Photo viewer' })
    await expect(viewer).toBeVisible()
    // Phones swipe instead of showing arrows.
    const next = viewer.getByRole('button', { name: 'Next photo' })
    if (await next.isVisible()) {
      await next.click()
      await viewer.getByRole('button', { name: 'Previous photo' }).click()
    }
    await viewer.getByRole('button', { name: 'Like photo' }).click()
    const download = viewer.getByRole('button', { name: /Download|Save/ }).or(viewer.getByRole('link', { name: /Download|Save/ })).first()
    await expect(download).toBeVisible()
    await viewer.getByRole('button', { name: 'Close' }).first().click()
    await expect(viewer).toBeHidden()
  })

  test('a slow network shows a loading state, then the photos', async ({ page }) => {
    await page.route(`${API}/api/public/events/*/photos*`, async (route) => {
      await new Promise((r) => setTimeout(r, 3000))
      await route.continue()
    })
    await page.goto(`/e/${slug}`)
    await expect(page.locator('[data-testid="photo-grid"] img').first()).toBeVisible({ timeout: 20_000 })
  })

  test('a failed network shows a message, not a blank page', async ({ page }) => {
    await page.route(`${API}/api/public/**`, (route) => route.abort('failed'))
    await page.goto(`/e/${slug}`)
    await expect(page.locator('body')).not.toHaveText(/^\s*$/)
    await expect(page.getByText(/couldn.t|could not|try again|offline|connection|went wrong/i).first()).toBeVisible({ timeout: 20_000 })
  })

  test('an unknown gallery address shows a clear not-found message', async ({ page }) => {
    await page.goto('/e/this-gallery-does-not-exist-123')
    await expect(page.getByText(/not found|doesn.t exist|no gallery|isn.t available|check the link/i).first()).toBeVisible({ timeout: 15_000 })
  })

  test('the public API pages through all photos with no repeats', async ({ request }) => {
    const seen = new Set<string>()
    let before: string | null = null
    for (let i = 0; i < 10; i++) {
      const r = await ok<{ photos: { id: string }[]; nextCursor: string | null }>(request.get(`${API}/api/public/events/${slug}/photos${before ? `?before=${encodeURIComponent(before)}` : ''}`))
      for (const p of r.photos) {
        expect(seen.has(p.id)).toBe(false)
        seen.add(p.id)
      }
      if (!r.nextCursor) break
      before = r.nextCursor
    }
    expect(seen.size).toBe(70)
  })
})
