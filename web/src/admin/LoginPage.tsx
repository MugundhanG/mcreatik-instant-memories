import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import '@fontsource/caveat/500.css'
import { adminApi, ApiError } from '../lib/api'
import mkLogo from '../assets/mk-logo.webp'
import { ForgotPassword } from '../shared/ForgotPassword'
import { PolicyLinks } from '../shared/policies/PolicyLayout'
import { auth, useSession } from './auth'
import { ErrorText } from './ui'
import { PasswordInput } from '../shared/PasswordInput'
import { emailError, requiredError } from '../shared/validate'

const field = 'block h-12 w-full rounded-lg border border-[#d9d2c7] bg-white px-4 text-[15px] text-ink placeholder:text-[#a59d92] transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10'

/** One drawn print (never a real photo): a coloured scene with simple shapes and a handwritten caption. */
function Polaroid({ caption, className, children }: { caption: string; className: string; children: ReactNode }) {
  return (
    <figure className={`absolute bg-[#fbf8f3] p-3 pb-12 shadow-[0_24px_50px_-12px_rgba(0,0,0,0.6)] ${className}`}>
      <div className="relative h-full w-full overflow-hidden">{children}</div>
      <figcaption className="absolute bottom-3 left-4 text-xl text-[#2a211d]" style={{ fontFamily: "'Caveat', cursive" }}>{caption}</figcaption>
    </figure>
  )
}

/** The right half: three prints from "last night's" event and the welcome line. Decorative only. */
function Showcase() {
  return (
    <aside aria-hidden="true" className="relative hidden overflow-hidden bg-[#2b2124] lg:flex lg:flex-col lg:justify-between">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_20%,rgba(120,80,60,0.35),transparent_60%)]" />
      <div className="relative mx-auto mt-[12vh] h-[420px] w-[640px] max-w-full">
        <Polaroid caption="Ravi & Meera · 14 Dec" className="left-0 top-16 h-[340px] w-[290px] -rotate-[8deg]">
          <div className="absolute inset-0 bg-gradient-to-br from-[#7a3b33] to-[#4a2727]" />
          <div className="absolute left-[22%] top-[34%] size-24 rounded-full bg-[#f4c58b]" />
          <div className="absolute left-[46%] top-[36%] size-20 rounded-full bg-[#e3a275]" />
        </Polaroid>
        <Polaroid caption="Under the lights" className="right-0 top-20 h-[330px] w-[290px] rotate-[8deg]">
          <div className="absolute inset-0 bg-gradient-to-b from-[#1c3348] to-[#122233]" />
          <div className="absolute left-[18%] top-[18%] size-4 rounded-full bg-[#f1e3c8]" />
          <div className="absolute right-[24%] top-[22%] size-3.5 rounded-full bg-[#f1e3c8]" />
          <div className="absolute left-[28%] top-[44%] size-24 rounded-full bg-[#e7a67c]" />
        </Polaroid>
        <Polaroid caption="Sangeet night ✦" className="left-[33%] top-0 z-10 h-[350px] w-[270px] rotate-[2deg]">
          <div className="absolute inset-0 bg-gradient-to-b from-[#ebb75a] to-[#d47e3a]" />
          <div className="absolute left-1/2 top-[22%] size-24 -translate-x-1/2 rounded-full bg-[#f6d6a6]" />
          <div className="absolute -bottom-16 left-1/2 h-40 w-[110%] -translate-x-1/2 rounded-[50%] bg-[#b4344a]" />
        </Polaroid>
      </div>
      <div className="relative px-14 pb-14">
        <p className="text-xs font-semibold tracking-[0.25em] text-[#c9a46a] uppercase">Your studio</p>
        <p className="mt-3 max-w-md font-display text-[2.6rem] leading-[1.15] text-[#f6efe6]">Pick up where last night’s event left off.</p>
        <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#cbbfb3]">Galleries, guest downloads and your couples’ album picks are waiting in your dashboard.</p>
      </div>
    </aside>
  )
}

/** Studio and McreatiK sign-in: the form on the left, a quiet showcase of the product on the right (wide screens). */
export default function LoginPage() {
  const session = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [keep, setKeep] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [touched, setTouched] = useState({ email: false, password: false })
  const [busy, setBusy] = useState(false)
  const [forgot, setForgot] = useState(false)

  if (session) return <Navigate to="/admin" replace />

  const emailMsg = touched.email ? emailError(email) : null
  const passwordMsg = touched.password ? requiredError(password, 'Enter your password') : null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched({ email: true, password: true })
    if (emailError(email) || requiredError(password, 'x')) return
    setBusy(true)
    setError(null)
    try {
      auth.signIn(await adminApi.login(email, password), keep)
      navigate((location.state as { from?: string } | null)?.from ?? '/admin', { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cannot reach the server')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="grid min-h-dvh bg-[#faf8f4] lg:grid-cols-[minmax(0,46%)_minmax(0,54%)]">
      <section className="flex min-h-dvh flex-col px-6 py-8 sm:px-12 lg:px-14">
        <div className="flex items-center gap-3">
          <img src={mkLogo} alt="" className="h-9 w-auto" width={57} height={36} />
          <div className="leading-tight">
            <p className="font-display text-xl font-semibold text-ink">McreatiK</p>
            <p className="text-[10px] tracking-[0.25em] text-muted uppercase">Instant Memories</p>
          </div>
        </div>

        <div className="my-auto w-full max-w-[420px] py-10">
          {forgot ? (
            <>
              <h1 className="font-display text-[2.6rem] leading-tight text-ink">Forgot password</h1>
              <div className="mt-6">
                <ForgotPassword request={adminApi.forgotPassword} initialEmail={email} onBack={() => setForgot(false)} />
              </div>
            </>
          ) : (
            <form onSubmit={submit} noValidate>
              <h1 className="font-display text-[2.6rem] leading-tight text-ink">Welcome back</h1>
              <p className="mt-1 text-[15px] text-muted">Sign in to your studio dashboard.</p>
              {error && <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">{error}</p>}

              <label className="mt-8 block">
                <span className="mb-2 block text-sm font-medium text-ink">Email</span>
                <input className={`${field} ${emailMsg ? 'border-red-400' : ''}`} type="email" autoComplete="username" inputMode="email" autoCapitalize="off"
                  placeholder="you@yourstudio.com" aria-invalid={!!emailMsg} value={email}
                  onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, email: true }))} />
              </label>
              <div className="min-h-6 pt-1"><ErrorText>{emailMsg}</ErrorText></div>

              <div className="mt-1">
                <div className="mb-2 flex items-baseline justify-between">
                  <label htmlFor="password" className="text-sm font-medium text-ink">Password</label>
                  <button type="button" onClick={() => setForgot(true)} className="text-sm text-muted underline underline-offset-2 hover:text-ink">Forgot password?</button>
                </div>
                <PasswordInput id="password" className={`${field} ${passwordMsg ? 'border-red-400' : ''}`} autoComplete="current-password" placeholder="Your password"
                  aria-invalid={!!passwordMsg} value={password}
                  onChange={(e) => setPassword(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, password: true }))} />
              </div>
              <div className="min-h-6 pt-1"><ErrorText>{passwordMsg}</ErrorText></div>

              <label className="mt-1 flex items-center gap-2.5 text-sm text-ink">
                <input type="checkbox" className="size-4 accent-[#1c1816]" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
                Keep me signed in on this device
              </label>

              <button type="submit" disabled={busy}
                className="mt-6 h-12 w-full rounded-lg bg-[#1c1816] text-[15px] font-semibold text-white shadow-[inset_0_-2px_0_#b8894a] transition-colors hover:bg-black disabled:opacity-60">
                {busy ? 'Signing in…' : 'Sign in'}
              </button>

              <p className="mt-8 text-sm text-muted">
                New to Instant Memories? <Link to="/admin/signup" className="font-medium text-ink underline underline-offset-2">Create a studio account</Link>
              </p>
            </form>
          )}
        </div>

        <PolicyLinks className="!justify-start" />
      </section>
      <Showcase />
    </main>
  )
}
