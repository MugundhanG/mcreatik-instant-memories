import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { request, type APIRequestContext, type Page } from '@playwright/test'

/** The local backend only. The tests refuse anything else, so they can never touch production data. */
export const API = process.env.E2E_API ?? 'http://localhost:8080'
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(API)) throw new Error(`E2E tests run against localhost only, not ${API}`)

export const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'admin@mcreatik.local', password: process.env.E2E_ADMIN_PASSWORD ?? 'change-me-please' }
export const OUTBOX = process.env.E2E_OUTBOX ?? ''

let ip = Math.floor(Math.random() * 200)
/**
 * Each API client looks like its own visitor (X-Forwarded-For), so the server's 10-a-minute sign-in limit is not hit
 * by the test run itself. The browser pages still come from one address, like a real studio's laptop.
 */
export async function client(token?: string): Promise<APIRequestContext> {
  ip = (ip + 1) % 250
  return request.newContext({
    baseURL: API,
    extraHTTPHeaders: { 'X-Forwarded-For': `10.123.${Math.floor(Math.random() * 250)}.${ip + 1}`, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  })
}

export async function ok<T = unknown>(res: Promise<import('@playwright/test').APIResponse> | import('@playwright/test').APIResponse): Promise<T> {
  const r = await res
  if (!r.ok()) throw new Error(`${r.url()} → ${r.status()} ${await r.text()}`)
  const text = await r.text()
  return (text ? JSON.parse(text) : null) as T
}

export interface Session { token: string; expiresAt: string; email: string; displayName: string; role: string; mustChangePassword: boolean }

export async function login(email: string, password: string): Promise<Session> {
  const c = await client()
  return ok<Session>(c.post('/api/auth/login', { data: { email, password } }))
}

export const adminSession = () => login(ADMIN.email, ADMIN.password)

export const unique = (prefix: string) => `${prefix}-${randomUUID().slice(0, 8)}`

/** A studio made by McreatiK (Studios → Add studio), on the given plan, already past its first-login password change. */
export async function createStudio(plan: 'STARTER' | 'PRO' | 'STUDIO' | 'PER_EVENT' = 'PRO', name = unique('Studio')) {
  const admin = await client((await adminSession()).token)
  const email = `${name.toLowerCase()}@e2e.local`
  const temporary = 'temporary-123'
  const studio = await ok<{ id: string }>(admin.post('/api/admin/studios', { data: { name, email, password: temporary, plan } }))
  const first = await login(email, temporary)
  const password = 'studio-password-1'
  await ok((await client(first.token)).post('/api/admin/account/password', { data: { currentPassword: temporary, newPassword: password } }))
  const session = await login(email, password)
  return { id: studio.id, name, email, password, session, api: await client(session.token) }
}
export type Studio = Awaited<ReturnType<typeof createStudio>>

export async function createEvent(studio: { api: APIRequestContext }, name = unique('Wedding'), extra: Record<string, unknown> = {}) {
  return ok<{ id: string; slug: string; name: string; galleryUrl: string }>(studio.api.post('/api/admin/events', {
    data: { name, eventDate: new Date().toISOString().slice(0, 10), status: 'LIVE', eventType: 'MAIN', ...extra },
  }))
}

export async function createUploader(studio: { api: APIRequestContext }, eventId: string) {
  const u = await ok<{ token: string }>(studio.api.post(`/api/admin/events/${eventId}/uploaders`, { data: { name: 'Camera 1' } }))
  return client(u.token)
}

const FIXTURES = join(process.env.E2E_TMP ?? '/tmp', 'mcreatik-e2e-photos')
/** Distinct small JPEGs (generated stock-like noise, never client photos). */
export function photo(index: number, size = 'small'): Buffer {
  const file = join(FIXTURES, `${size}-${index}.jpg`)
  if (!existsSync(file)) {
    execFileSync('python3', ['-I', '-c', `
import sys, random
from PIL import Image, ImageDraw
w, h = (1600, 1067) if sys.argv[3] == 'large' else (800, 533)
random.seed(int(sys.argv[2]))
im = Image.new('RGB', (w, h), tuple(random.randrange(256) for _ in range(3)))
d = ImageDraw.Draw(im)
for _ in range(40):
    x, y = random.randrange(w), random.randrange(h)
    d.ellipse([x, y, x + random.randrange(40, 300), y + random.randrange(40, 300)], fill=tuple(random.randrange(256) for _ in range(3)))
import os; os.makedirs(os.path.dirname(sys.argv[1]), exist_ok=True)
im.save(sys.argv[1], 'JPEG', quality=85)
`, file, String(index), size])
  }
  return readFileSync(file)
}

/** The uploader's protocol: ask for an upload slot, PUT the bytes, report it complete. Returns the photo id. */
export async function uploadPhoto(uploader: APIRequestContext, bytes: Buffer, fileName = `IMG_${randomUUID().slice(0, 6)}.JPG`) {
  const res = await ok<{ photoId: string; outcome: string; upload?: { url: string; headers?: Record<string, string> } }>(uploader.post('/api/uploader/uploads', {
    data: { fileName, fileSize: bytes.length, mimeType: 'image/jpeg', checksumSha256: createHash('sha256').update(bytes).digest('hex') },
  }))
  if (res.outcome === 'UPLOAD' && res.upload) {
    const put = await (await client()).put(res.upload.url, { data: bytes, headers: { 'Content-Type': 'image/jpeg', ...(res.upload.headers ?? {}) } })
    if (!put.ok()) throw new Error(`PUT ${res.upload.url} → ${put.status()}`)
    await ok(uploader.post(`/api/uploader/uploads/${res.photoId}/complete`))
  }
  return res
}

/** Waits until the public gallery shows at least n photos (the server makes web versions in the background). */
export async function waitForGallery(slug: string, n: number, timeoutMs = 45_000) {
  const c = await client()
  const end = Date.now() + timeoutMs
  for (;;) {
    const r = await c.get(`/api/public/events/${slug}/photos`)
    if (r.ok()) {
      const body = await r.json()
      const count = (body.photos ?? body.items ?? []).length
      // The first page holds up to 40: past that, it's enough that the page is full.
      if (count >= Math.min(n, 40)) return body
    }
    if (Date.now() > end) throw new Error(`Gallery ${slug} did not reach ${n} photos`)
    await new Promise((res) => setTimeout(res, 500))
  }
}

/** Signs the browser in as this session, the way the app stores it ("keep me signed in"). */
export async function signInBrowser(page: Page, session: Session) {
  await page.addInitScript((s) => {
    localStorage.setItem('mcreatik.admin.session', JSON.stringify({ ...s, issuedAt: Date.now() }))
  }, session)
}

/** The newest email the local backend wrote to its outbox for this address. */
export async function latestMail(to: string, timeoutMs = 10_000): Promise<{ subject: string; body: string }> {
  if (!OUTBOX) throw new Error('Set E2E_OUTBOX to the backend MAIL_OUTBOX_DIR')
  const end = Date.now() + timeoutMs
  for (;;) {
    const files = existsSync(OUTBOX) ? readdirSync(OUTBOX).filter((f) => f.includes(to.replace(/[^A-Za-z0-9@._-]/g, '_'))) : []
    if (files.length) {
      const newest = files.map((f) => join(OUTBOX, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
      const text = readFileSync(newest, 'utf8')
      const subject = /^Subject: (.*)$/m.exec(text)?.[1] ?? ''
      return { subject, body: text.split('\n\n').slice(1).join('\n\n') }
    }
    if (Date.now() > end) throw new Error(`No email for ${to}`)
    await new Promise((res) => setTimeout(res, 300))
  }
}

/** Direct database access to the LOCAL test database, only to move time (plan end dates). */
export function sql(statement: string) {
  return execFileSync('su', ['postgres', '-c', `psql -d mcreatik -tAc "${statement.replace(/"/g, '\\"')}"`]).toString().trim()
}

/** The studio dashboard's own upload (edited photos for the couple's gallery): the browser makes the web version. */
export async function uploadToCoupleGallery(studio: { api: APIRequestContext }, eventId: string, bytes: Buffer, name = `FINAL_${randomUUID().slice(0, 6)}.jpg`) {
  // 1. Ask where to put the original, 2. PUT it straight to storage, 3. send the gallery versions.
  const checksum = createHash('sha256').update(bytes).digest('hex')
  const session = await ok<{ upload?: { url: string; headers?: Record<string, string> } }>(studio.api.post(`/api/admin/events/${eventId}/original-uploads`, {
    data: { fileName: name, fileSize: bytes.length, mimeType: 'image/jpeg', checksumSha256: checksum, gallery: 'CLIENT' },
  }))
  if (session.upload) {
    const put = await (await client()).put(session.upload.url, { data: bytes, headers: { 'Content-Type': 'image/jpeg', ...(session.upload.headers ?? {}) } })
    if (!put.ok()) throw new Error(`PUT ${session.upload.url} → ${put.status()}`)
  }
  return ok(studio.api.post(`/api/admin/events/${eventId}/photos`, {
    multipart: {
      web: { name, mimeType: 'image/jpeg', buffer: bytes },
      thumbnail: { name, mimeType: 'image/jpeg', buffer: bytes },
      fileName: name, fileSize: String(bytes.length), mimeType: 'image/jpeg',
      checksumSha256: createHash('sha256').update(bytes).digest('hex'), width: '800', height: '533', gallery: 'CLIENT', original: 'true',
    },
  }))
}
