import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { adminApi, ApiError } from '../lib/api'
import { auth } from './auth'
import LoginPage from './LoginPage'
import SignupPage from './SignupPage'

// Google's real button can't run in tests: a stand-in hands back a credential whose payload holds the email.
const credential = `x.${btoa(JSON.stringify({ email: 'new@gmail.test' }))}.y`
vi.mock('../shared/GoogleButton', () => ({
  GoogleButton: ({ onCredential }: { onCredential: (c: string) => void }) => <button type="button" onClick={() => onCredential(credential)}>Google</button>,
}))
vi.mock('../lib/api', async (orig) => ({
  ...(await orig<typeof import('../lib/api')>()),
  adminApi: {
    login: vi.fn(), forgotPassword: vi.fn(), googleSignIn: vi.fn(), signup: vi.fn(), sendSignupCode: vi.fn(),
    authProviders: vi.fn(async () => ({ googleClientId: 'client-123' })),
    signupOptions: vi.fn(async () => ({ channels: ['EMAIL'], freeEvents: 1 })),
  },
}))

const page = () => render(
  <MemoryRouter initialEntries={['/admin/login']}>
    <Routes>
      <Route path="/admin/login" element={<LoginPage />} />
      <Route path="/admin/signup" element={<SignupPage />} />
      <Route path="/admin" element={<p>Dashboard</p>} />
    </Routes>
  </MemoryRouter>,
)

describe('Continue with Google', () => {
  beforeEach(() => auth.signOut())
  afterEach(() => vi.mocked(adminApi.googleSignIn).mockReset())

  it('signs a studio in with its Google account', async () => {
    vi.mocked(adminApi.googleSignIn).mockResolvedValue({ token: 't', expiresAt: '2099-01-01T00:00:00Z', email: 'new@gmail.test', displayName: 'Lens', role: 'STUDIO', mustChangePassword: false })
    page()
    await userEvent.click(await screen.findByRole('button', { name: 'Google' }))
    expect(await screen.findByText('Dashboard')).toBeInTheDocument()
    expect(adminApi.googleSignIn).toHaveBeenCalledWith(credential)
  })

  it('sends a Gmail with no studio to signup, where no email code is needed', async () => {
    vi.mocked(adminApi.googleSignIn).mockRejectedValue(new ApiError(404, 'NO_ACCOUNT', 'No account'))
    vi.mocked(adminApi.signup).mockResolvedValue({ token: 't', expiresAt: '2099-01-01T00:00:00Z', email: 'new@gmail.test', displayName: 'Fresh', role: 'STUDIO', mustChangePassword: false })
    const user = userEvent.setup()
    page()
    await user.click(await screen.findByRole('button', { name: 'Google' }))
    expect(await screen.findByTestId('google-verified')).toHaveTextContent('new@gmail.test')
    expect(screen.getByLabelText(/^Email/)).toHaveValue('new@gmail.test')
    await user.type(screen.getByLabelText('Studio name'), 'Fresh Frames')
    await user.type(screen.getByLabelText('City'), 'Salem')
    await user.type(screen.getByLabelText(/^Password/), 'long-enough-123')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(adminApi.signup).toHaveBeenCalledWith(expect.objectContaining({ email: 'new@gmail.test', googleCredential: credential, studioName: 'Fresh Frames' })))
    expect(adminApi.sendSignupCode).not.toHaveBeenCalled()
  })
})
