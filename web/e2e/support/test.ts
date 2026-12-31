import { test as base } from '@playwright/test'
import { API } from './api'

let n = 0
/**
 * The app's API rate-limits sign-ins per address. Each test's browser gets its own address (X-Forwarded-For, which
 * the local backend trusts), like separate studios on separate networks, so one test run doesn't trip the limit.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    n = (n + 1) % 250
    const ip = `10.200.${Math.floor(Math.random() * 250)}.${n + 1}`
    await page.route(`${API}/**`, (route) => route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } }))
    await provide(page)
  },
})
export { expect } from '@playwright/test'
