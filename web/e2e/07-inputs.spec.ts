import { expect, test } from './support/test'
import { createStudio, ok, signInBrowser } from './support/api'

// Business risk #7: empty, invalid, hostile and very large input.
test.describe('Input handling', () => {
  test('event names: empty, too long, and HTML are handled safely', async ({ page }) => {
    const s = await createStudio('PRO')
    for (const name of ['', '   ', 'x'.repeat(5000)]) {
      const r = await s.api.post('/api/admin/events', { data: { name, eventDate: '2099-01-01', eventType: 'MAIN' } })
      expect(r.status(), JSON.stringify(name.slice(0, 10))).toBe(400)
    }
    const html = '<img src=x onerror="window.__xss=1">Wedding'
    const e = await ok<{ id: string; slug: string }>(s.api.post('/api/admin/events', { data: { name: html, eventDate: '2099-01-01', eventType: 'MAIN', status: 'LIVE' } }))
    await signInBrowser(page, s.session)
    await page.goto(`/admin/events/${e.id}`)
    await page.goto(`/e/${e.slug}`)
    await page.waitForTimeout(1500)
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  })

  test('bad dates, unknown fields and wrong types are refused, not crashed', async () => {
    const s = await createStudio('PRO')
    for (const data of [
      { name: 'A', eventDate: 'not-a-date', eventType: 'MAIN' },
      { name: 'A', eventDate: '2099-01-01', eventType: 'BANANA' },
      JSON.stringify('just a string'),
    ]) {
      const r = await s.api.post('/api/admin/events', { data, headers: { 'Content-Type': 'application/json' } })
      expect(r.status(), JSON.stringify(data)).toBeGreaterThanOrEqual(400)
      expect(r.status(), JSON.stringify(data)).toBeLessThan(500)
    }
  })

  // BUG-L2: a body that is not JSON (Content-Type text/plain) answers 500 instead of 415.
  test.fail('a non-JSON content type is refused with a 4xx', async () => {
    const s = await createStudio('PRO')
    const r = await s.api.post('/api/admin/events', { data: 'x', headers: { 'Content-Type': 'text/plain' } })
    expect(r.status()).toBeLessThan(500)
  })

  test('the signup form rejects bad input before sending anything', async ({ page }) => {
    await page.goto('/admin/signup')
    await page.getByLabel(/^Email/).fill('not an email')
    await page.getByLabel(/WhatsApp/).fill('12345')
    await page.getByLabel(/^Password/).fill('short')
    await page.getByRole('button', { name: 'Send code' }).click()
    await expect(page.getByText('Enter a valid email address', { exact: false }).first()).toBeVisible()
    await expect(page.getByText('At least 10 characters')).toBeVisible()
    await expect(page.getByText(/WhatsApp number, like/)).toBeVisible()
  })

  test('a very large request body is refused', async () => {
    const s = await createStudio('PRO')
    const r = await s.api.patch('/api/admin/account', { data: { displayName: 'x'.repeat(2_000_000) } })
    expect(r.status()).toBeGreaterThanOrEqual(400)
    expect(r.status()).toBeLessThan(500)
  })
})
