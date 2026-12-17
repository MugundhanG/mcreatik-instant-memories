import { expect, test } from '@playwright/test'
import { client, createEvent, createStudio, createUploader, ok, photo, signInBrowser, uploadPhoto, waitForGallery } from './support/api'

// Business risk #2: one studio must never see or change another studio's events, photos, people or money.
test.describe('Access control between studios', () => {
  test('studio B gets nothing from studio A by id, through any endpoint', async () => {
    const a = await createStudio('PRO')
    const b = await createStudio('PRO')
    const event = await createEvent(a, 'A private wedding')
    const uploader = await createUploader(a, event.id)
    const up = await uploadPhoto(uploader, photo(10))
    await waitForGallery(event.slug, 1)

    const reads = [
      `/api/admin/events/${event.id}`, `/api/admin/events/${event.id}/stats`, `/api/admin/events/${event.id}/photos`,
      `/api/admin/events/${event.id}/clients`, `/api/admin/events/${event.id}/album`, `/api/admin/events/${event.id}/categories`,
      `/api/admin/events/${event.id}/photo-facets`, `/api/admin/events/${event.id}/face-search`, `/api/admin/events/${event.id}/logo`,
      `/api/admin/photos/${up.photoId}/original`,
    ]
    for (const path of reads) {
      const r = await b.api.get(path)
      expect([403, 404], `${path} → ${r.status()}`).toContain(r.status())
    }
    const writes: [string, string, unknown][] = [
      ['patch', `/api/admin/events/${event.id}`, { name: 'Hacked' }],
      ['patch', `/api/admin/events/${event.id}/access`, { liveGallery: false }],
      ['post', `/api/admin/events/${event.id}/uploaders`, { name: 'Intruder' }],
      ['post', `/api/admin/events/${event.id}/clients`, { name: 'X', email: 'x@e2e.local', password: 'password-1234' }],
      ['post', `/api/admin/events/${event.id}/delete-photos`, { confirmName: 'A private wedding' }],
      ['patch', `/api/admin/photos/${up.photoId}`, { hidden: true }],
      ['delete', `/api/admin/photos/${up.photoId}`, undefined],
      ['post', `/api/admin/events/${event.id}/photos/bulk`, { photoIds: [up.photoId], action: 'HIDE' }],
      ['put', `/api/admin/events/${event.id}/face-search`, { enabled: true }],
      ['post', `/api/admin/events/${event.id}/downloads`, {}],
    ]
    for (const [method, path, data] of writes) {
      const r = await (b.api as unknown as Record<string, (p: string, o?: object) => Promise<import('@playwright/test').APIResponse>>)[method](path, data === undefined ? {} : { data })
      expect([400, 403, 404], `${method.toUpperCase()} ${path} → ${r.status()}`).toContain(r.status())
    }
    // Nothing changed for studio A.
    const still = await ok<{ name: string; liveGalleryEnabled: boolean }>(a.api.get(`/api/admin/events/${event.id}`))
    expect(still.name).toBe('A private wedding')
    expect(still.liveGalleryEnabled).toBe(true)
    expect((await waitForGallery(event.slug, 1)).photos).toHaveLength(1)
    // B's event list doesn't include A's event.
    const list = await ok<{ id: string }[]>(b.api.get('/api/admin/events'))
    expect(list.map((e) => e.id)).not.toContain(event.id)
  })

  test('a studio cannot use McreatiK-only screens or approve its own payments', async () => {
    const s = await createStudio('PRO')
    for (const path of ['/api/admin/studios', '/api/admin/billing/payments', '/api/admin/billing/settings', '/api/admin/billing/storage-plans', '/api/admin/face-usage']) {
      expect([403], path).toContain((await s.api.get(path)).status())
    }
    const put = await s.api.put('/api/admin/billing/storage-plans', { data: { starterPrice: 1, proPrice: 1, studioPrice: 1, starterGb: 9999, proGb: 9999, studioGb: 9999 } })
    expect(put.status()).toBe(403)
    const patchSelf = await s.api.patch(`/api/admin/billing/studios/${s.id}`, { data: { plan: 'UNLIMITED' } })
    expect(patchSelf.status()).toBe(403)
  })

  test('a couple sees only their own event', async () => {
    const studio = await createStudio('PRO')
    const mine = await createEvent(studio, 'Couple One')
    const other = await createEvent(studio, 'Couple Two')
    const upOther = await uploadPhoto(await createUploader(studio, other.id), photo(11))
    await waitForGallery(other.slug, 1)
    await ok(studio.api.post(`/api/admin/events/${mine.id}/clients`, { data: { name: 'Priya', email: 'priya-e2e@e2e.local', password: 'couple-pass-123' } }))
    const couple = await client()
    const s = await ok<{ token: string }>(couple.post('/api/client/auth/login', { data: { email: 'priya-e2e@e2e.local', password: 'couple-pass-123', eventSlug: mine.slug } }))
    const c = await client(s.token)
    const photos = await ok<{ photos: { id: string }[] }>(c.get('/api/client/photos'))
    expect(photos.photos.map((p) => p.id)).not.toContain(upOther.photoId)
    const dl = await c.get(`/api/client/photos/${upOther.photoId}/download`)
    expect([403, 404]).toContain(dl.status())
    const sel = await c.put(`/api/client/photos/${upOther.photoId}/selected`, { data: { selected: true } })
    expect([400, 403, 404]).toContain(sel.status())
    // A studio token is not a couple token, and the reverse.
    expect([401, 403]).toContain((await (await client(s.token)).get('/api/admin/events')).status())
    expect([401, 403]).toContain((await studio.api.get('/api/client/me')).status())
  })

  test('a gallery McreatiK turned off stays off for guests', async () => {
    const studio = await createStudio('PRO')
    const event = await createEvent(studio)
    await uploadPhoto(await createUploader(studio, event.id), photo(12))
    await waitForGallery(event.slug, 1)
    await ok(studio.api.patch(`/api/admin/events/${event.id}/access`, { data: { liveGallery: false } }))
    const r = await (await client()).get(`/api/public/events/${event.slug}/photos`)
    expect(r.ok()).toBe(false)
  })

  test('changing the event id in the address bar shows no other studio data in the dashboard', async ({ page }) => {
    const a = await createStudio('PRO')
    const b = await createStudio('PRO')
    const event = await createEvent(a, 'Secret Sangeet')
    await signInBrowser(page, b.session)
    await page.goto(`/admin/events/${event.id}`)
    await expect(page.getByText('Secret Sangeet')).toHaveCount(0)
  })
})
