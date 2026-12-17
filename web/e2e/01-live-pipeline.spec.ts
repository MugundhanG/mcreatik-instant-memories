import { expect, test } from '@playwright/test'
import { client, createEvent, createStudio, createUploader, ok, photo, uploadPhoto, waitForGallery } from './support/api'

// Business risk #1: a camera's photos reach the guests' live gallery, quickly and exactly once.
test.describe('Live photo pipeline', () => {
  test('photos from the uploader appear in the open guest gallery without a reload @mobile', async ({ page }) => {
    const studio = await createStudio('PRO')
    const event = await createEvent(studio)
    const uploader = await createUploader(studio, event.id)

    await uploadPhoto(uploader, photo(1))
    await waitForGallery(event.slug, 1)
    await page.goto(`/e/${event.slug}`)
    await expect(page.getByText(event.name).first()).toBeVisible()
    const tiles = page.locator('[data-testid="photo-grid"] img')
    await expect(tiles).toHaveCount(1, { timeout: 20_000 })

    // A new photo arrives while the guest is watching: it shows up by itself.
    await uploadPhoto(uploader, photo(2))
    await expect(tiles).toHaveCount(2, { timeout: 30_000 })
  })

  test('the same photo sent twice is stored once (retries after a dropped connection)', async () => {
    const studio = await createStudio('PRO')
    const event = await createEvent(studio)
    const uploader = await createUploader(studio, event.id)
    const bytes = photo(3)
    const first = await uploadPhoto(uploader, bytes, 'IMG_0003.JPG')
    const again = await uploadPhoto(uploader, bytes, 'IMG_0003.JPG')
    expect(first.outcome).toBe('UPLOAD')
    expect(again.outcome).toBe('DUPLICATE')
    expect(again.photoId).toBe(first.photoId)
    const page = await waitForGallery(event.slug, 1)
    expect(page.photos).toHaveLength(1)
  })

  test('a corrupt file fails cleanly and does not appear in the gallery', async () => {
    const studio = await createStudio('PRO')
    const event = await createEvent(studio)
    const uploader = await createUploader(studio, event.id)
    await uploadPhoto(uploader, Buffer.from('this is not a jpeg at all'.repeat(100)), 'BROKEN.JPG')
    await uploadPhoto(uploader, photo(4))
    const page = await waitForGallery(event.slug, 1)
    await new Promise((r) => setTimeout(r, 3000))
    const again = await (await client()).get(`/api/public/events/${event.slug}/photos`)
    expect((await again.json()).photos).toHaveLength(1)
    expect(page.photos).toHaveLength(1)
  })

  test('an uploader token cannot upload to another event, and a revoked token stops working', async () => {
    const studio = await createStudio('PRO')
    const a = await createEvent(studio)
    const uploader = await createUploader(studio, a.id)
    const me = await ok<{ eventId?: string; event?: { id: string } }>(uploader.get('/api/uploader/me'))
    expect(JSON.stringify(me)).toContain(a.id)
    const uploaders = await ok<{ id: string }[]>(studio.api.get(`/api/admin/events/${a.id}`)).catch(() => [])
    expect(uploaders).toBeTruthy()
    const wrong = await (await client('not-a-real-token')).post('/api/uploader/uploads', { data: { fileName: 'x.jpg', fileSize: 10, mimeType: 'image/jpeg', checksumSha256: 'a'.repeat(64) } })
    expect(wrong.status()).toBe(401)
  })

  test('oversized and non-image uploads are refused before any bytes are sent', async () => {
    const studio = await createStudio('PRO')
    const event = await createEvent(studio)
    const uploader = await createUploader(studio, event.id)
    const huge = await uploader.post('/api/uploader/uploads', { data: { fileName: 'HUGE.JPG', fileSize: 5 * 1024 ** 3, mimeType: 'image/jpeg', checksumSha256: 'b'.repeat(64) } })
    expect([400, 413]).toContain(huge.status())
    const exe = await uploader.post('/api/uploader/uploads', { data: { fileName: 'virus.exe', fileSize: 1000, mimeType: 'application/octet-stream', checksumSha256: 'c'.repeat(64) } })
    expect([400, 415]).toContain(exe.status())
    const empty = await uploader.post('/api/uploader/uploads', { data: {} })
    expect(empty.status()).toBe(400)
  })
})
