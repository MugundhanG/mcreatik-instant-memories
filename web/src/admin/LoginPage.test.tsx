import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { adminApi, ApiError } from '../lib/api'
import { auth } from './auth'
import LoginPage from './LoginPage'

vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), adminApi: { login: vi.fn(), forgotPassword: vi.fn(), googleSignIn: vi.fn(), authProviders: vi.fn(async () => ({ googleClientId: null })) } }))

const renderPage = () => render(<MemoryRouter><LoginPage /></MemoryRouter>)

describe('Sign in', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    auth.signOut()
    vi.mocked(adminApi.login).mockReset()
  })

  it('goes back to the page the studio asked for, with its query, after signing in', async () => {
    const user = userEvent.setup()
    vi.mocked(adminApi.login).mockResolvedValue({ token: 't', expiresAt: '2099-01-01T00:00:00Z', email: 'owner@studio.com', displayName: 'Lens', role: 'STUDIO', mustChangePassword: false })
    function Where() {
      const l = useLocation()
      return <output data-testid="where">{l.pathname + l.search}</output>
    }
    render(
      <MemoryRouter initialEntries={[{ pathname: '/admin/login', state: { from: '/admin/events/e1?tab=photos' } }]}>
        <Routes>
          <Route path="/admin/login" element={<LoginPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    )
    await user.type(screen.getByLabelText('Email'), 'owner@studio.com')
    await user.type(screen.getByLabelText('Password'), 'secret-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/events/e1?tab=photos')
  })

  it('shows a message under each empty or wrong field and does not call the server', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByText('Enter a valid email address, like name@studio.com')).toBeInTheDocument()
    expect(screen.getByText('Enter your password')).toBeInTheDocument()
    expect(adminApi.login).not.toHaveBeenCalled()
  })

  it('shows the server error in a banner', async () => {
    const user = userEvent.setup()
    vi.mocked(adminApi.login).mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong email or password'))
    renderPage()
    await user.type(screen.getByLabelText('Email'), 'owner@studio.com')
    await user.type(screen.getByLabelText('Password'), 'secret-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Wrong email or password')).toBeInTheDocument()
  })

  it('keeps the sign-in after the browser closes only when "Keep me signed in" is ticked', async () => {
    const user = userEvent.setup()
    vi.mocked(adminApi.login).mockResolvedValue({ token: 't', expiresAt: '2099-01-01T00:00:00Z', email: 'owner@studio.com', displayName: 'Lens', role: 'STUDIO', mustChangePassword: false })
    renderPage()
    expect(screen.getByRole('checkbox', { name: 'Keep me signed in on this device' })).toBeChecked()
    expect(screen.getByText(/New to Instant Memories\?/)).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Keep me signed in on this device' }))
    await user.type(screen.getByLabelText('Email'), 'owner@studio.com')
    await user.type(screen.getByLabelText('Password'), 'secret-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(sessionStorage.getItem('mcreatik.admin.session')).toContain('owner@studio.com')
    expect(localStorage.getItem('mcreatik.admin.session')).toBeNull()
  })
})
