import { expect, test } from './support/test'
import { adminSession, client, createEvent, createStudio, createUploader, ok, photo, signInBrowser, sql, uploadPhoto } from './support/api'

// Business risk #3: revenue. UPI QR payments are checked by McreatiK by hand (no gateway, no webhooks).
test.beforeAll(() => {
  sql("UPDATE billing_settings SET upi_id = 'mcreatik-e2e@okicici', payee_name = 'McreatiK Test'")
})

const utr = () => String(Math.floor(1e11 + Math.random() * 9e11))

test.describe('Plans and payments', () => {
  test('a new studio buys Pro by UPI: held until McreatiK approves, then active', async ({ page }) => {
    const studio = await createStudio('PER_EVENT')
    await signInBrowser(page, studio.session)
    await page.goto('/admin')
    await page.getByRole('button', { name: 'See plans' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('radio', { name: /Pro/ }).click()
    await expect(dialog.getByTestId('amount')).toHaveText('₹1,999')
    await dialog.getByRole('radio', { name: /Yearly/ }).click()
    await expect(dialog.getByTestId('amount')).toHaveText('₹19,990')
    await dialog.getByRole('radio', { name: /Monthly/ }).click()
    const ref = utr()
    await dialog.getByRole('textbox').fill(ref)
    await dialog.getByRole('button', { name: "I've paid ₹1,999" }).click()
    await expect(dialog.getByTestId('payment-held')).toBeVisible()

    // Not active until McreatiK finds it in the bank.
    let plan = await ok<{ plan: string; active: boolean }>(studio.api.get('/api/admin/billing/plan'))
    expect(plan.active && plan.plan === 'PRO').toBe(false)
    const admin = await client((await adminSession()).token)
    const pending = await ok<{ id: string; utr: string }[]>(admin.get('/api/admin/billing/payments?status=PENDING'))
    const payment = pending.find((p) => p.utr === ref)!
    expect(payment).toBeTruthy()
    await ok(admin.post(`/api/admin/billing/payments/${payment.id}/approve`))
    plan = await ok(studio.api.get('/api/admin/billing/plan'))
    expect(plan).toMatchObject({ plan: 'PRO', active: true })

    // Approving twice is refused.
    expect((await admin.post(`/api/admin/billing/payments/${payment.id}/approve`)).status()).toBe(409)
    await page.reload()
    await expect(page.getByTestId('plan-usage')).toContainText('Pro plan')
  })

  test('a rejected payment buys nothing, and a transaction id can only be used once', async () => {
    const one = await createStudio('PER_EVENT')
    const two = await createStudio('PER_EVENT')
    const ref = utr()
    const p = await ok<{ id: string }>(one.api.post('/api/admin/billing/payments', { data: { item: 'PLAN', plan: 'STARTER', quantity: 1, utr: ref } }))
    const dup = await two.api.post('/api/admin/billing/payments', { data: { item: 'PLAN', plan: 'STARTER', quantity: 1, utr: ref } })
    expect(dup.status()).toBe(409)
    const admin = await client((await adminSession()).token)
    await ok(admin.post(`/api/admin/billing/payments/${p.id}/reject`, { data: { note: 'Not in the bank' } }))
    const plan = await ok<{ plan: string; active: boolean }>(one.api.get('/api/admin/billing/plan'))
    expect(plan.plan === 'STARTER' && plan.active).toBe(false)
  })

  test('only monthly or yearly can be bought, and the price is the server’s', async () => {
    const s = await createStudio('PER_EVENT')
    for (const quantity of [0, 3, 13, -1]) {
      const r = await s.api.post('/api/admin/billing/quote', { data: { item: 'PLAN', plan: 'PRO', quantity } })
      expect(r.status(), `quantity ${quantity}`).toBe(400)
    }
    // A made-up amount sent by the browser is ignored: the server prices it.
    const pay = await ok<{ amount: number }>(s.api.post('/api/admin/billing/payments', { data: { item: 'PLAN', plan: 'PRO', quantity: 1, utr: utr(), amount: 1 } }))
    expect(pay.amount).toBe(1999)
  })

  test('when a plan ends, new events and uploads stop and the dashboard says so', async ({ page }) => {
    const studio = await createStudio('PRO')
    const event = await createEvent(studio)
    const uploader = await createUploader(studio, event.id)
    sql(`UPDATE admin_users SET plan_paid_until = current_date - 3 WHERE id = '${studio.id}'`)
    expect((await studio.api.post('/api/admin/events', { data: { name: 'After end', eventDate: '2099-01-01', eventType: 'MAIN' } })).status()).toBe(402)
    const up = await uploader.post('/api/uploader/uploads', { data: { fileName: 'A.JPG', fileSize: 1000, mimeType: 'image/jpeg', checksumSha256: 'd'.repeat(64) } })
    expect(up.status()).toBe(409)
    expect((await up.json()).code).toBe('PLAN_ENDED')
    await signInBrowser(page, studio.session)
    await page.goto('/admin')
    await expect(page.getByTestId('plan-ended')).toContainText('New photos and new events are paused')
  })

  test('the free event is small and the second event asks for a plan', async ({ page }) => {
    const studio = await createStudio('PER_EVENT')
    sql(`UPDATE admin_users SET trial_events = 1 WHERE id = '${studio.id}'`)
    const free = await createEvent(studio)
    expect(sql(`SELECT storage_quota_gb FROM events WHERE id = '${free.id}'`)).toBe('5')
    const face = await studio.api.put(`/api/admin/events/${free.id}/face-search`, { data: { enabled: true } })
    expect(face.status()).toBe(402)
    await signInBrowser(page, studio.session)
    await page.goto('/admin/events/new')
    await page.getByLabel(/Event name/).fill('Second event')
    await page.getByRole('button', { name: 'Create event' }).click()
    await expect(page.getByRole('dialog', { name: 'Choose a monthly plan' })).toBeVisible()
  })

  test('photos count against the plan: uploads stop past a full plan (with 10% room for a live event)', async () => {
    const studio = await createStudio('STARTER')
    const event = await createEvent(studio)
    const uploader = await createUploader(studio, event.id)
    await uploadPhoto(uploader, photo(20))
    await new Promise((r) => setTimeout(r, 3000))
    sql(`UPDATE photos SET media_bytes = 221 * 1024::bigint * 1024 * 1024 WHERE event_id = '${event.id}'`)
    const r = await uploader.post('/api/uploader/uploads', { data: { fileName: 'B.JPG', fileSize: 1000, mimeType: 'image/jpeg', checksumSha256: 'e'.repeat(64) } })
    expect(r.status()).toBe(409)
    expect((await r.json()).code).toBe('STORAGE_FULL')
  })
})
