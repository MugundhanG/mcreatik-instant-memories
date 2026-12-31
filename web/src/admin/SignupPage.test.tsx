import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { whatsappError } from '../shared/validate'
import { auth } from './auth'
import SignupPage from './SignupPage'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function Dashboard() {
  const welcome = (useLocation().state as { welcome?: boolean } | null)?.welcome === true
  return <p>Dashboard{welcome ? ' with welcome' : ''}</p>
}

function setUp(handler: (path: string, body: Record<string, string>) => Response) {
  const calls: { path: string; body: Record<string, string> }[] = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    calls.push({ path, body })
    if (path === '/api/auth/signup' && !init?.method) return json({ channels: ['EMAIL'], freeEvents: 1 })
    return handler(path, body)
  }))
  render(
    <MemoryRouter initialEntries={['/admin/signup']}>
      <Routes>
        <Route path="/admin/signup" element={<SignupPage />} />
        <Route path="/admin" element={<Dashboard />} />
      </Routes>
    </MemoryRouter>,
  )
  return calls
}

async function fillDetails(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Studio name'), 'Lens & Light')
  await user.type(screen.getByLabelText(/^Email/), 'hello@lens.test')
  await user.type(screen.getByLabelText(/WhatsApp number/), '98765 43210')
  await user.type(screen.getByLabelText('City'), 'Chennai')
  await user.type(screen.getByLabelText(/^Password/), 'long-enough-123')
  await user.click(screen.getByRole('checkbox'))
}

describe('Studio signup', () => {
  afterEach(() => {
    auth.signOut()
    vi.unstubAllGlobals()
  })

  it('sends an email code, then creates the account and signs in', async () => {
    const user = userEvent.setup()
    const calls = setUp((path) => path === '/api/auth/signup/code'
      ? json({ channel: 'EMAIL', sentTo: 'he•••@lens.test', expiresInSeconds: 600, resendInSeconds: 60 })
      : json({ token: 't', expiresAt: '2099-01-01T00:00:00Z', email: 'hello@lens.test', displayName: 'Lens & Light', role: 'STUDIO', mustChangePassword: false }, 201))
    expect(await screen.findByText(/Try your first event free/)).toBeInTheDocument()
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Send code' }))
    expect(await screen.findByText(/he•••@lens.test/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Send again in/ })).toBeDisabled()
    await user.type(screen.getByLabelText('6-digit code'), '123456')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    // The new studio lands on the dashboard with its welcome note.
    expect(await screen.findByText('Dashboard with welcome')).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/api/auth/signup' && c.body.code)?.body).toMatchObject({
      email: 'hello@lens.test', code: '123456', studioName: 'Lens & Light', whatsapp: '98765 43210', city: 'Chennai',
    })
  })

  it('checks the details before sending a code', async () => {
    const user = userEvent.setup()
    const calls = setUp(() => json({}))
    await user.click(await screen.findByRole('button', { name: 'Send code' }))
    expect(screen.getByText("Enter your studio's name")).toBeInTheDocument()
    expect(screen.getByText('At least 10 characters')).toBeInTheDocument()
    expect(screen.getByText('Enter your city')).toBeInTheDocument()
    expect(screen.getByText('Please agree to continue')).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/api/auth/signup/code')).toBe(false)
  })

  it('shows the server message when the email already has an account', async () => {
    const user = userEvent.setup()
    setUp(() => json({ code: 'EMAIL_TAKEN', message: 'This email already has an account. Sign in, or use "Forgot password".' }, 409))
    await screen.findByText(/Try your first event free/)
    await fillDetails(user)
    await user.click(screen.getByRole('button', { name: 'Send code' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('already has an account'))
  })

  it('accepts Indian mobiles and international numbers', () => {
    expect(whatsappError('98765 43210')).toBeNull()
    expect(whatsappError('09876543210')).toBeNull()
    expect(whatsappError('+44 7700 900123')).toBeNull()
    expect(whatsappError('')).toBeNull()
    expect(whatsappError('12345')).not.toBeNull()
  })
})
