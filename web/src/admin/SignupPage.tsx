import { useEffect, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { adminApi, ApiError } from '../lib/api'
import mkLogo from '../assets/mk-logo.webp'
import { PasswordInput } from '../shared/PasswordInput'
import { PolicyLinks } from '../shared/policies/PolicyLayout'
import { emailError, whatsappError } from '../shared/validate'
import { GoogleButton } from '../shared/GoogleButton'
import { auth, useSession } from './auth'
import { Button, ErrorText, Field, inputClass } from './ui'

const MIN_PASSWORD = 10

type Form = { studioName: string; email: string; whatsapp: string; city: string; password: string }

/**
 * Studios create their own account in two steps: their details, then the 6-digit code emailed to them. They are
 * signed in straight away, with one free event to try it.
 */
export default function SignupPage() {
  const session = useSession()
  const [created, setCreated] = useState(false)
  const navigate = useNavigate()
  // Came from "Continue with Google" with a Gmail that has no studio yet: Google has checked the email, so no code.
  const fromGoogle = (useLocation().state as { googleCredential?: string; email?: string } | null) ?? {}
  const [google, setGoogle] = useState<{ credential: string; email: string } | null>(
    fromGoogle.googleCredential ? { credential: fromGoogle.googleCredential, email: fromGoogle.email ?? '' } : null)
  const [googleId, setGoogleId] = useState<string | null>(null)
  const [form, setForm] = useState<Form>({ studioName: '', email: fromGoogle.email ?? '', whatsapp: '', city: '', password: '' })
  const [touched, setTouched] = useState(false)
  const [agree, setAgree] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [wait, setWait] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [freeEvents, setFreeEvents] = useState(1)

  useEffect(() => {
    adminApi.signupOptions().then((o) => setFreeEvents(o.freeEvents)).catch(() => {})
    adminApi.authProviders().then((p) => setGoogleId(p.googleClientId)).catch(() => {})
  }, [])
  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  // Signing in re-renders this page with a session before createAccount's own navigate runs, so this redirect is
  // the one that happens: it must carry the welcome note for an account made here.
  if (session) return <Navigate to="/admin" replace state={created ? { welcome: true } : undefined} />

  const errors = {
    studioName: form.studioName.trim().length < 2 ? "Enter your studio's name" : null,
    email: emailError(form.email),
    city: form.city.trim().length < 2 ? 'Enter your city' : null,
    whatsapp: whatsappError(form.whatsapp),
    password: form.password.length < MIN_PASSWORD ? `At least ${MIN_PASSWORD} characters` : null,
  }
  const show = (k: keyof typeof errors) => (touched ? errors[k] : null)
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault()
    setTouched(true)
    if (Object.values(errors).some(Boolean) || !agree) return
    if (google) {
      await createAccount()
      return
    }
    setBusy(true)
    setError(null)
    try {
      const sent = await adminApi.sendSignupCode(form.email.trim())
      setSentTo(sent.sentTo)
      setWait(sent.resendInSeconds)
      setCode('')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cannot reach the server')
    } finally {
      setBusy(false)
    }
  }

  const create = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit code')
      return
    }
    await createAccount()
  }

  const createAccount = async () => {
    setBusy(true)
    setError(null)
    try {
      const account = await adminApi.signup({
        email: form.email.trim(), ...(google ? { googleCredential: google.credential } : { code: code.trim() }), studioName: form.studioName.trim(), password: form.password,
        whatsapp: form.whatsapp.trim() || undefined, city: form.city.trim(),
      })
      // Committed before signIn, whose re-render runs the redirect above.
      flushSync(() => setCreated(true))
      auth.signIn(account)
      navigate('/admin', { replace: true, state: { welcome: true } })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Cannot reach the server')
      setBusy(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-stone-50 px-4 py-8">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-line bg-white p-6 shadow-sm sm:p-8">
        <div className="text-center">
          <img src={mkLogo} alt="" className="mx-auto mb-3 h-12 w-auto" width={76} height={48} />
          <h1 className="font-display text-2xl font-semibold">Create your studio account</h1>
          <p className="mt-1 text-sm text-muted">Live QR photo galleries for your events. {freeEvents === 1 ? 'Try your first event free.' : `${freeEvents} free events to start.`}</p>
        </div>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">{error}</p>}

        {!sentTo ? (
          <form onSubmit={sendCode} noValidate className="space-y-3" aria-label="Your details">
            {googleId && !google && (
              <div className="pb-2">
                <GoogleButton clientId={googleId} text="signup_with" onCredential={(credential) => {
                  const email = googleEmail(credential)
                  setGoogle({ credential, email })
                  setForm((f) => ({ ...f, email }))
                }} />
                <div className="mt-4 flex items-center gap-3 text-[13px] text-muted"><span className="h-px flex-1 bg-line" />or with your email<span className="h-px flex-1 bg-line" /></div>
              </div>
            )}
            {google && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900" data-testid="google-verified">Google has confirmed <b>{google.email}</b>: no code needed. Add your studio's details.</p>}
            <Field label="Studio name">
              <input className={inputClass} autoComplete="organization" value={form.studioName} onChange={set('studioName')} aria-invalid={!!show('studioName')} />
            </Field>
            <ErrorText>{show('studioName')}</ErrorText>
            <Field label="Email" hint="We send a code to check it's yours">
              <input className={inputClass} type="email" autoComplete="email" inputMode="email" autoCapitalize="off" value={form.email} onChange={set('email')} aria-invalid={!!show('email')} readOnly={!!google} />
            </Field>
            <ErrorText>{show('email')}</ErrorText>
            <Field label="WhatsApp number (optional)" hint="For event-day help from McreatiK">
              <input className={inputClass} type="tel" autoComplete="tel" inputMode="tel" placeholder="98765 43210" value={form.whatsapp} onChange={set('whatsapp')} aria-invalid={!!show('whatsapp')} />
            </Field>
            <ErrorText>{show('whatsapp')}</ErrorText>
            <Field label="City">
              <input className={inputClass} autoComplete="address-level2" value={form.city} onChange={set('city')} aria-invalid={!!show('city')} />
            </Field>
            <ErrorText>{show('city')}</ErrorText>
            <Field label="Password">
              <PasswordInput className={inputClass} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} aria-invalid={!!show('password')} />
            </Field>
            <ErrorText>{show('password')}</ErrorText>
            <label className="flex items-start gap-2 pt-1 text-sm">
              <input type="checkbox" className="mt-0.5 size-4" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span className="text-muted">I agree to the <a href="/terms" target="_blank" rel="noreferrer" className="underline underline-offset-2">terms</a> and <a href="/privacy" target="_blank" rel="noreferrer" className="underline underline-offset-2">privacy notice</a>.</span>
            </label>
            {touched && !agree && <ErrorText>Please agree to continue</ErrorText>}
            <Button type="submit" variant="primary" disabled={busy} className="w-full">{busy ? (google ? 'Creating account…' : 'Sending code…') : google ? 'Create account' : 'Send code'}</Button>
          </form>
        ) : (
          <form onSubmit={create} noValidate className="space-y-4" aria-label="Enter the code">
            <p className="text-center text-sm">We emailed a 6-digit code to <b>{sentTo}</b>. It works for 10 minutes.</p>
            <input className={`${inputClass} text-center font-mono text-2xl tracking-[0.5em]`} aria-label="6-digit code" autoComplete="one-time-code"
              inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
            <Button type="submit" variant="primary" disabled={busy || code.length !== 6} className="w-full">{busy ? 'Creating account…' : 'Create account'}</Button>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted underline underline-offset-2 hover:text-ink" onClick={() => { setSentTo(null); setError(null) }}>Change details</button>
              <button type="button" className="text-muted underline underline-offset-2 hover:text-ink disabled:no-underline disabled:opacity-60" disabled={wait > 0 || busy} onClick={() => void sendCode()}>
                {wait > 0 ? `Send again in ${wait}s` : 'Send a new code'}
              </button>
            </div>
            <p className="text-center text-xs text-muted">No email? Check spam or promotions, from connect@mcreatik.com.</p>
          </form>
        )}

        <p className="border-t border-line pt-4 text-center text-sm text-muted">
          Already have an account? <Link to="/admin/login" className="font-medium text-ink underline underline-offset-2">Sign in</Link>
        </p>
        <PolicyLinks />
      </div>
    </main>
  )
}

/** The email inside a Google credential, to fill in the form (the server checks the token with Google). */
function googleEmail(credential: string): string {
  try {
    const part = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(part)) as { email?: string }).email ?? ''
  } catch {
    return ''
  }
}
