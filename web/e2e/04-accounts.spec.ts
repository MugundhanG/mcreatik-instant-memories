import { expect, test } from './support/test'
import { ADMIN, createStudio, latestMail, signInBrowser, unique } from './support/api'

// Business risk #4: studios who can't get in are lost signups.
test.describe('Accounts', () => {
  test('a studio signs up with an emailed code and lands on its dashboard with a free event @mobile', async ({ page }) => {
    // BUG-L1 (Low): the welcome note never shows; the page's "already signed in" redirect drops the welcome flag.
    test.fail()
    const email = `${unique('signup').toLowerCase()}@e2e.local`
    await page.goto('/admin/signup')
    await page.getByLabel('Studio name').fill(unique('Lens'))
    await page.getByLabel(/^Email/).fill(email)
    await page.getByLabel('City').fill('Chennai')
    await page.getByLabel(/^Password/).fill('studio-password-1')
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Send code' }).click()
    const mail = await latestMail(email)
    const code = /\b(\d{6})\b/.exec(mail.subject)![1]
    await page.getByLabel('6-digit code').fill(code)
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page).toHaveURL(/\/admin\/?$/)
    await expect(page.getByTestId('welcome')).toBeVisible()
  })

  test('a wrong code is refused and the page says so', async ({ page }) => {
    const email = `${unique('wrong').toLowerCase()}@e2e.local`
    await page.goto('/admin/signup')
    await page.getByLabel('Studio name').fill(unique('Lens'))
    await page.getByLabel(/^Email/).fill(email)
    await page.getByLabel('City').fill('Madurai')
    await page.getByLabel(/^Password/).fill('studio-password-1')
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Send code' }).click()
    const code = /\b(\d{6})\b/.exec((await latestMail(email)).subject)![1]
    await page.getByLabel('6-digit code').fill(code === '000000' ? '111111' : '000000')
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page.getByRole('alert')).toContainText('not right')
  })

  test('sign in, wrong password, sign out', async ({ page }) => {
    const s = await createStudio('PRO')
    await page.goto('/admin/login')
    await page.getByLabel('Email').fill(s.email)
    await page.getByLabel('Password', { exact: true }).fill('wrong-password-1')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await page.getByLabel('Password', { exact: true }).fill(s.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Events' })).toBeVisible()
    await page.getByRole('button', { name: /Sign out/ }).or(page.getByRole('link', { name: /Sign out/ })).first().click()
    await expect(page).toHaveURL(/\/admin\/login/)
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/admin\/login/)
  })

  test('forgot password: the emailed temporary password signs in and asks for a new one', async ({ page }) => {
    const s = await createStudio('PRO')
    await page.goto('/admin/login')
    await page.getByRole('button', { name: 'Forgot password?' }).click()
    await page.getByLabel(/Email/).fill(s.email)
    await page.getByRole('button', { name: /Send|Email me|Reset/ }).click()
    const mail = await latestMail(s.email)
    const temporary = /Temporary password: (\S+)/.exec(mail.body)![1]
    await page.goto('/admin/login')
    await page.getByLabel('Email').fill(s.email)
    await page.getByLabel('Password', { exact: true }).fill(temporary)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText(/choose (your own|a new) password/i).first()).toBeVisible()
  })

  test('an expired session goes back to sign-in; a forged one too', async ({ page }) => {
    const s = await createStudio('PRO')
    await signInBrowser(page, { ...s.session, expiresAt: new Date(Date.now() - 60_000).toISOString() })
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/admin\/login/)

    const page2 = await page.context().newPage()
    await page2.addInitScript(() => localStorage.setItem('mcreatik.admin.session', JSON.stringify({ token: 'forged.token.value', expiresAt: '2099-01-01T00:00:00Z', email: 'x@y.z', displayName: 'X', role: 'SUPER_ADMIN', issuedAt: Date.now() })))
    await page2.goto('/admin/studios')
    await expect(page2).toHaveURL(/\/admin\/login/, { timeout: 15_000 })
  })

  test('“keep me signed in” off: the session is gone in a new browser session', async ({ browser }) => {
    const s = await createStudio('PRO')
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    await page.goto('/admin/login')
    await page.getByLabel('Email').fill(s.email)
    await page.getByLabel('Password', { exact: true }).fill(s.password)
    await page.getByRole('checkbox', { name: 'Keep me signed in on this device' }).uncheck()
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Events' })).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('mcreatik.admin.session'))).toBeNull()
    await ctx.close()
  })

  test('after signing in, the studio returns to the page it asked for', async ({ page }) => {
    // BUG-M1 (Medium): the studio lands on Events instead; the "already signed in" redirect wins over the return path.
    test.fail()
    const s = await createStudio('PRO')
    await page.goto('/admin/install')
    await expect(page).toHaveURL(/\/admin\/login/)
    await page.getByLabel('Email').fill(s.email)
    await page.getByLabel('Password', { exact: true }).fill(s.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/admin\/install/)
  })

  test('McreatiK admin signs in through the form', async ({ page }) => {
    await page.goto('/admin/login')
    await page.getByLabel('Email').fill(ADMIN.email)
    await page.getByLabel('Password', { exact: true }).fill(ADMIN.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('link', { name: 'Studios' }).first()).toBeVisible()
  })
})
