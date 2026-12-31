import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import '@fontsource/caveat/500.css'
import { adminApi, ApiError } from '../lib/api'
import mkLogo from '../assets/mk-logo.webp'
// Stock photos, pre-blurred and small: a mood, never a client's photo.
import bride from '../assets/login/bride.webp'
import couple from '../assets/login/couple.webp'
import pheras from '../assets/login/pheras.webp'
import venue from '../assets/login/venue.webp'
import { GoogleButton } from '../shared/GoogleButton'
import { ForgotPassword } from '../shared/ForgotPassword'
import { PolicyLinks } from '../shared/policies/PolicyLayout'
import { auth, useSession } from './auth'
import { ErrorText } from './ui'
import { PasswordInput } from '../shared/PasswordInput'
import { emailError, requiredError } from '../shared/validate'

const field = 'block h-12 w-full rounded-lg border border-[#d9d2c7] bg-white px-4 text-[15px] text-ink placeholder:text-[#a59d92] transition-colors focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10'

/** One print: a stock photo, pre-blurred (no face is recognisable), in a white frame with a handwritten caption. */
function Polaroid({ src, caption, className, captionRight = false }: { src: string; caption: string; className: string; captionRight?: boolean }) {
  return (
    <figure className={`absolute overflow-hidden bg-[#fbf8f3] p-3 pb-12 shadow-[0_26px_50px_-12px_rgba(0,0,0,0.65)] ${className}`}>
      <img src={src} alt="" className="h-full w-full object-cover" />
      <figcaption className={`absolute bottom-3 text-[22px] text-[#2a211d] ${captionRight ? 'right-4' : 'left-4'}`} style={{ fontFamily: "'Caveat', cursive" }}>{caption}</figcaption>
    </figure>
  )
}

/** A guest holding up a phone to the QR stand (line art). */
const Guest = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x},${y}) scale(${s})`}>
    <circle cx="0" cy="0" r="20" /><path d="M-34 96 C-34 46 34 46 34 96" /><path d="M-18 40 L-16 30" />
    <rect x="-35" y="6" width="18" height="30" rx="4" /><line x1="-30" y1="12" x2="-22" y2="12" />
  </g>
)

/** How it works, drawn in gold at 25%: the laptop with the uploader, the phone with the live gallery, guests scanning. */
function Scene() {
  return (
    <svg viewBox="0 0 800 520" preserveAspectRatio="xMidYMid meet" className="absolute inset-x-0 top-[40%] h-[42%] w-full opacity-25">
      <g fill="none" stroke="#e9c992" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <g transform="translate(40,230)">
          <rect x="0" y="0" width="250" height="160" rx="10" /><rect x="14" y="14" width="222" height="132" rx="4" />
          <path d="M-30 176 L280 176 L264 192 L-14 192 Z" />
          <circle cx="44" cy="44" r="10" /><line x1="64" y1="40" x2="150" y2="40" /><line x1="64" y1="52" x2="120" y2="52" />
          <rect x="30" y="76" width="60" height="44" rx="3" /><rect x="100" y="76" width="60" height="44" rx="3" /><rect x="170" y="76" width="52" height="44" rx="3" />
        </g>
        <g transform="translate(330,210)"><path d="M0 30 a40 40 0 0 1 56 0" /><path d="M12 42 a22 22 0 0 1 32 0" /><circle cx="28" cy="54" r="3" /></g>
        <g transform="translate(420,140)">
          <rect x="0" y="0" width="130" height="250" rx="18" /><line x1="48" y1="14" x2="82" y2="14" />
          <rect x="12" y="32" width="50" height="60" rx="3" /><rect x="68" y="32" width="50" height="60" rx="3" />
          <rect x="12" y="98" width="50" height="60" rx="3" /><rect x="68" y="98" width="50" height="60" rx="3" />
          <rect x="12" y="164" width="50" height="60" rx="3" /><rect x="68" y="164" width="50" height="60" rx="3" />
        </g>
        <g transform="translate(620,250)">
          <rect x="0" y="0" width="90" height="110" rx="6" />
          <rect x="14" y="14" width="22" height="22" /><rect x="54" y="14" width="22" height="22" /><rect x="14" y="54" width="22" height="22" />
          <path d="M54 56 h8 v8 M70 56 h6 M54 72 h22 M62 64 v12" /><line x1="20" y1="92" x2="70" y2="92" />
          <path d="M20 110 L10 150 M70 110 L80 150" />
        </g>
        <Guest x={600} y={410} s={0.9} /><Guest x={700} y={400} /><Guest x={760} y={440} s={0.8} />
      </g>
    </svg>
  )
}

/** The right half on wide screens: a soft venue backdrop, three prints, the drawing of how it works, and a welcome line. */
function Showcase() {
  return (
    <aside aria-hidden="true" className="relative hidden overflow-hidden bg-[#2b2124] lg:block">
      <img src={venue} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#2b2124]/40 to-[#2b2124] to-85%" />
      <Scene />
      <div className="absolute left-1/2 top-[7%] h-[440px] w-[640px] -translate-x-1/2">
        <Polaroid src={pheras} caption="Pheras · 14 Dec" className="left-0 top-[60px] h-[300px] w-[240px] -rotate-[8deg]" />
        <Polaroid src={couple} caption="Ravi & Meera" captionRight className="right-0 top-[70px] h-[300px] w-[240px] rotate-[8deg]" />
        <Polaroid src={bride} caption="Sangeet night ✦" className="left-[190px] top-0 z-10 h-[350px] w-[260px] rotate-[2deg]" />
      </div>
      <div className="absolute bottom-14 left-14 max-w-md">
        <p className="text-xs font-semibold tracking-[0.25em] text-[#c9a46a] uppercase">Your studio</p>
        <p className="mt-3 font-display text-[2.6rem] leading-[1.15] text-[#f6efe6]">Pick up where last night’s event left off.</p>
        <p className="mt-4 text-[15px] leading-relaxed text-[#cbbfb3]">Galleries, guest downloads and your couples’ album picks are waiting in your dashboard.</p>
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
  const [googleId, setGoogleId] = useState<string | null>(null)
  useEffect(() => {
    adminApi.authProviders().then((p) => setGoogleId(p.googleClientId)).catch(() => {})
  }, [])

  // The page the studio asked for before signing in. Also used by the signed-in redirect below, which runs as
  // soon as sign-in stores the session (before the handler's own navigate), so both must go to the same place.
  const from = (location.state as { from?: string } | null)?.from ?? '/admin'
  if (session) return <Navigate to={from} replace />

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
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cannot reach the server')
    } finally {
      setBusy(false)
    }
  }

  const withGoogle = async (credential: string) => {
    setBusy(true)
    setError(null)
    try {
      auth.signIn(await adminApi.googleSignIn(credential), keep)
      navigate(from, { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NO_ACCOUNT') {
        // A Gmail with no studio yet: carry on to signup with the email checked by Google (no code needed).
        navigate('/admin/signup', { state: { googleCredential: credential, email: googleEmail(credential) } })
        return
      }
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

              {googleId && (
                <div className="mt-7">
                  <GoogleButton clientId={googleId} onCredential={(c) => void withGoogle(c)} />
                  <div className="mt-5 flex items-center gap-3 text-[13px] text-[#8b8277]"><span className="h-px flex-1 bg-[#e2dbd0]" />or sign in with email<span className="h-px flex-1 bg-[#e2dbd0]" /></div>
                </div>
              )}

              <label className={`${googleId ? 'mt-4' : 'mt-8'} block`}>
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

/** The email inside a Google credential, only to fill in the signup form (the server checks the token itself). */
function googleEmail(credential: string): string {
  try {
    const part = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(part)) as { email?: string }).email ?? ''
  } catch {
    return ''
  }
}
