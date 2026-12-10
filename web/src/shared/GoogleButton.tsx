import { useEffect, useRef } from 'react'

interface GoogleId {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: 'popup'; auto_select?: boolean }) => void
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void
}
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

const SRC = 'https://accounts.google.com/gsi/client'
let loading: Promise<void> | null = null

/** Loads Google's sign-in script once (allowed by the page's security headers). */
function loadGoogle(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve()
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = SRC
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => { loading = null; reject(new Error('Google sign-in could not load')) }
    document.head.appendChild(s)
  })
  return loading
}

/**
 * Google's own "Continue with Google" button (its look is set by Google). On success it hands back the credential, a
 * signed token the server checks with Google before signing anyone in.
 */
export function GoogleButton({ clientId, onCredential, text = 'continue_with' }: {
  clientId: string
  onCredential: (credential: string) => void
  text?: 'continue_with' | 'signup_with' | 'signin_with'
}) {
  const box = useRef<HTMLDivElement>(null)
  const callback = useRef(onCredential)
  useEffect(() => {
    callback.current = onCredential
  }, [onCredential])

  useEffect(() => {
    let active = true
    loadGoogle().then(() => {
      const el = box.current
      const id = window.google?.accounts.id
      if (!active || !el || !id) return
      id.initialize({ client_id: clientId, callback: (r) => callback.current(r.credential), ux_mode: 'popup', auto_select: false })
      id.renderButton(el, { theme: 'outline', size: 'large', text, shape: 'rectangular', logo_alignment: 'center', width: Math.min(400, el.clientWidth || 400) })
    }).catch(() => {})
    return () => { active = false }
  }, [clientId, text])

  return <div ref={box} className="flex min-h-11 w-full justify-center" data-testid="google-button" />
}
