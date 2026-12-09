/**
 * In-browser stand-in for the McreatiK backend, used only by the demo build (VITE_DEMO=1).
 * It answers the app's real API calls (fetch) and its live stream (EventSource), so the demo runs
 * the production UI code unchanged. Nothing here is included in the production bundle.
 */
import { localIsoDate } from '../lib/format'
import { API_BASE_URL } from '../lib/api'
import type { AdminPhoto, EventStatus, PublicPhoto, UploaderStatus } from '../lib/types'
import { generatePhoto } from './photos'

const GALLERY_BASE = 'https://gallery.mcreatik.com/e/'
const ARRIVAL_MS = 7_000

interface DemoUploader {
  id: string
  name: string
  lastSeenAt: number
  offlineUntil: number
  queued: number
  tokenPrefix: string
}

interface DemoPhoto {
  id: string
  uploaderId: string | null
  originalFileName: string
  fileSize: number
  thumbnailUrl: string
  webUrl: string
  width: number
  height: number
  readyAt: string
  createdAt: string
  hidden?: boolean
  liked?: boolean
}

interface DemoEvent {
  id: string
  name: string
  slug: string
  eventDate: string
  status: EventStatus
  coverPhotoId: string | null
  retentionUntil: string | null
  createdAt: string
  photos: DemoPhoto[] // newest first
  uploaders: DemoUploader[]
  nextFrame: number
}

let idCounter = 1
const uid = (prefix: string) => `${prefix}-${(idCounter++).toString(16).padStart(8, '0')}-demo`
let seedCounter = 11
let clock = Date.now()
const nowIso = () => {
  clock = Math.max(clock + 1, Date.now())
  return new Date(clock).toISOString()
}
const today = () => localIsoDate()
const plusDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10)

const events: DemoEvent[] = []
/** Demo events have "Find my photos" on; the dashboard toggle can switch it off for a look. */
const faceSearchOn: Record<string, boolean> = {}
/** "Remember me" in the demo: a match is the photos that "look like" the guest and how many photos existed when it was last checked. */
const matches = new Map<string, { eventId: string; photoIds: string[]; known: number }>()
/** Demo stand-in for face recognition: a photo "shows the guest" for about one in three ids. */
const looksLikeGuest = (p: DemoPhoto) => [...p.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 3 === 0

function makeUploaders(names: string[]): DemoUploader[] {
  return names.map((name) => ({ id: uid('upl'), name, lastSeenAt: Date.now() - 3_000, offlineUntil: 0, queued: 0, tokenPrefix: 'mku_' + Math.random().toString(36).slice(2, 8) }))
}

function createPhoto(event: DemoEvent, uploader: DemoUploader | null, readyAt: string): DemoPhoto {
  const frame = event.nextFrame++
  const camera = uploader?.name ?? 'Camera'
  const img = generatePhoto(seedCounter++, `Demo photo · ${camera} · #${frame}`)
  return {
    id: uid('photo'),
    uploaderId: uploader?.id ?? null,
    originalFileName: `IMG_${String(4000 + frame).padStart(4, '0')}.JPG`,
    fileSize: 8_000_000 + Math.round(Math.random() * 6_000_000),
    ...img,
    readyAt,
    createdAt: readyAt,
  }
}

function addEvent(name: string, slug: string, status: EventStatus, eventDate: string, cameras: string[], photoCount: number) {
  const event: DemoEvent = {
    id: uid('evt'), name, slug, eventDate, status, coverPhotoId: null, retentionUntil: plusDays(eventDate, 90),
    createdAt: new Date(Date.now() - 86_400_000).toISOString(), photos: [], uploaders: makeUploaders(cameras), nextFrame: 1,
  }
  for (let i = photoCount; i > 0; i--) {
    const up = event.uploaders[i % event.uploaders.length] ?? null
    event.photos.unshift(createPhoto(event, up, new Date(Date.now() - i * 4 * 60_000).toISOString()))
  }
  events.push(event)
  return event
}

function seed() {
  addEvent('Arun & Priya Wedding', 'arun-priya-7k3d', 'LIVE', today(), ['Camera 1', 'Camera 2', 'Camera 3'], 18)
  const bday = addEvent('Kavya’s 30th Birthday', 'kavya-30-m2qa', 'COMPLETED', plusDays(today(), -9), ['Camera 1'], 6)
  bday.uploaders.forEach((u) => (u.lastSeenAt = Date.now() - 9 * 86_400_000))
  addEvent('Nexa Corporate Summit', 'nexa-summit-h7tr', 'DRAFT', plusDays(today(), 12), [], 0)
}

// ---------------- live stream ----------------

type Listener = (e: MessageEvent) => void

class DemoEventSource {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSED = 2
  readonly url: string
  readyState = DemoEventSource.CONNECTING
  onerror: (() => void) | null = null
  private listeners: Record<string, Listener[]> = {}
  readonly slug: string

  constructor(url: string) {
    this.url = url
    this.slug = decodeURIComponent(url.split('/events/')[1]?.split('/')[0] ?? '')
    subscribers.add(this)
    setTimeout(() => this.emit('CONNECTED', {}), 150)
  }

  addEventListener(type: string, fn: Listener) {
    ;(this.listeners[type] ??= []).push(fn)
  }

  removeEventListener(type: string, fn: Listener) {
    this.listeners[type] = (this.listeners[type] ?? []).filter((l) => l !== fn)
  }

  emit(type: string, data: unknown) {
    if (this.readyState === DemoEventSource.CLOSED) return
    this.readyState = DemoEventSource.OPEN
    for (const fn of this.listeners[type] ?? []) fn(new MessageEvent(type, { data: JSON.stringify(data) }))
  }

  close() {
    this.readyState = DemoEventSource.CLOSED
    subscribers.delete(this)
  }
}

const subscribers = new Set<DemoEventSource>()

function broadcast(event: DemoEvent, type: string, data: unknown) {
  for (const s of subscribers) if (s.slug === event.slug) s.emit(type, data)
}

function toPublic(p: DemoPhoto): PublicPhoto {
  return { id: p.id, thumbnailUrl: p.thumbnailUrl, webUrl: p.webUrl, width: p.width, height: p.height, readyAt: p.readyAt, cursor: p.id }
}

function toAdmin(p: DemoPhoto): AdminPhoto {
  return {
    id: p.id, uploaderId: p.uploaderId, originalFileName: p.originalFileName, status: 'READY', failureReason: null,
    fileSize: p.fileSize, width: p.width, height: p.height, thumbnailUrl: p.thumbnailUrl, webUrl: p.webUrl,
    capturedAt: p.readyAt, uploadedAt: p.readyAt, readyAt: p.readyAt, createdAt: p.createdAt,
    originalAvailable: false, hidden: !!p.hidden, liked: !!p.liked, categoryId: null, selected: false,
  }
}

function publish(event: DemoEvent, uploader: DemoUploader | null) {
  const photo = createPhoto(event, uploader, nowIso())
  event.photos.unshift(photo)
  if (event.status === 'UPCOMING') {
    event.status = 'LIVE'
    broadcast(event, 'EVENT_STATUS', { eventId: event.id, status: 'LIVE', live: true })
  }
  if (uploader) uploader.lastSeenAt = Date.now()
  broadcast(event, 'PHOTO_READY', { eventId: event.id, photoId: photo.id, ...toPublic(photo) })
  notify()
}

// ---------------- simulation ----------------

let auto = true
const changeListeners = new Set<() => void>()
const notify = () => changeListeners.forEach((l) => l())

function tick() {
  const now = Date.now()
  for (const event of events) {
    if (event.status !== 'LIVE' || event.uploaders.length === 0) continue
    for (const u of event.uploaders) {
      if (u.offlineUntil > now) continue
      if (u.offlineUntil && u.offlineUntil <= now) {
        // Back online: the queued photos arrive one after another, nothing lost.
        u.offlineUntil = 0
        const backlog = u.queued
        u.queued = 0
        for (let i = 0; i < backlog; i++) setTimeout(() => publish(event, u), 400 * i)
      }
      u.lastSeenAt = now
    }
  }
}

function arrive() {
  if (!auto) return
  const event = events.find((e) => e.slug === 'arun-priya-7k3d')
  if (!event || event.status !== 'LIVE') return
  const u = event.uploaders[Math.floor(Math.random() * event.uploaders.length)]
  if (u.offlineUntil > Date.now()) {
    u.queued++ // shooting continues while offline: photos wait on the laptop
    return
  }
  publish(event, u)
}

function outageCycle() {
  const event = events.find((e) => e.slug === 'arun-priya-7k3d')
  const cam3 = event?.uploaders.find((u) => u.name === 'Camera 3')
  if (cam3 && auto) cam3.offlineUntil = Date.now() + 30_000
}

export const demo = {
  /** Adds a photo to the gallery with this slug right now. */
  addPhoto(slug: string) {
    const event = events.find((e) => e.slug === slug)
    if (!event || event.status === 'ARCHIVED' || event.status === 'DRAFT') return false
    const online = event.uploaders.filter((u) => u.offlineUntil <= Date.now())
    publish(event, online[Math.floor(Math.random() * online.length)] ?? null)
    return true
  },
  isAuto: () => auto,
  setAuto(on: boolean) {
    auto = on
    notify()
  },
  subscribe(listener: () => void) {
    changeListeners.add(listener)
    return () => {
      changeListeners.delete(listener)
    }
  },
  mainSlug: 'arun-priya-7k3d',
}

// ---------------- API ----------------

const json = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const notFound = () => json({ code: 'NOT_FOUND', message: 'Not found' }, 404)

function effectiveStatus(u: DemoUploader): UploaderStatus {
  return Date.now() - u.lastSeenAt < 45_000 && u.offlineUntil <= Date.now() ? 'ONLINE' : 'OFFLINE'
}

function detail(e: DemoEvent) {
  const cover = e.photos.find((p) => p.id === e.coverPhotoId)
  return {
    id: e.id, name: e.name, slug: e.slug, eventDate: e.eventDate, startTime: null, endTime: null, status: e.status,
    coverPhotoId: e.coverPhotoId, coverUrl: cover?.webUrl ?? null, galleryUrl: GALLERY_BASE + e.slug, ownerId: DEMO_OWNER, ownerName: 'Demo',
    retentionUntil: e.retentionUntil, createdAt: e.createdAt, updatedAt: e.createdAt,
  }
}

function stats(e: DemoEvent) {
  const uploaders = e.uploaders.map((u) => {
    const mine = e.photos.filter((p) => p.uploaderId === u.id)
    return {
      id: u.id, name: u.name, status: effectiveStatus(u), lastSeenAt: new Date(u.lastSeenAt).toISOString(),
      deviceIdentifier: `${u.name.toLowerCase().replace(/\s/g, '-')}-laptop`, tokenPrefix: u.tokenPrefix,
      photosUploaded: mine.length, photosReady: mine.length, queuePending: u.queued, queueFailed: 0, lastError: null,
      lastUploadAt: mine[0]?.readyAt ?? null, paused: false,
      camera: effectiveStatus(u) === 'ONLINE' ? 'CONNECTED' : 'NOT_CONNECTED', cameraLastPhotoAt: mine[0]?.readyAt ?? null,
    }
  })
  return {
    totalPhotos: e.photos.length, readyPhotos: e.photos.length, guestPhotos: e.photos.length, clientPhotos: 0, inProgressPhotos: 0, failedPhotos: 0,
    storageBytes: e.photos.reduce((s, p) => s + Math.round(p.fileSize / 12), 0), activeUploaders: uploaders.filter((u) => u.status !== 'OFFLINE').length,
    latestPhoto: e.photos[0] ? toAdmin(e.photos[0]) : null, uploaders,
    hiddenPhotos: e.photos.filter((p) => p.hidden).length, likedPhotos: e.photos.filter((p) => p.liked).length,
  }
}

function page<T>(items: T[], index: number, limit: number) {
  const slice = items.slice(index, index + limit)
  return { slice, next: index + limit < items.length }
}

function credentials(u: DemoUploader) {
  const token = 'mku_demo_' + Math.random().toString(36).slice(2, 14)
  u.tokenPrefix = token.slice(0, 10)
  const code = 'MCK1.' + btoa(JSON.stringify({ server: 'https://api.mcreatik.com', token })).replace(/=+$/, '')
  return { uploaderId: u.id, name: u.name, token, connectionCode: code }
}

/** Plausible numbers for the demo dashboard (scaled to the event's photos). */
function demoAnalytics(e: DemoEvent) {
  const n = e.photos.length
  if (n === 0) return { totals: { people: 0, qrScans: 0, visits: 0, photoViews: 0, downloads: 0, downloaders: 0, shares: 0, instagramClicks: 0 }, hours: [], topPhotos: [], lastActivityAt: null }
  const people = Math.round(n * 2.4)
  const curve = [0.05, 0.12, 0.22, 0.31, 0.27, 0.18, 0.1, 0.04]
  const day = e.eventDate
  return {
    totals: { people, qrScans: Math.round(people * 0.78), visits: Math.round(people * 1.4), photoViews: people * 11, downloads: Math.round(people * 1.3), downloaders: Math.round(people * 0.42), shares: 0, instagramClicks: Math.round(people * 0.09) },
    hours: curve.map((f, i) => ({ hour: `${day}T${String(16 + i).padStart(2, '0')}:00`, people: Math.round(people * f), photoViews: Math.round(people * f * 11), downloads: Math.round(people * f * 1.3) })),
    topPhotos: e.photos.slice(0, 8).map((p, i) => ({ photoId: p.id, thumbnailUrl: p.thumbnailUrl, fileName: p.originalFileName, views: Math.round(people * (0.9 - i * 0.08)), downloads: Math.round(people * (0.3 - i * 0.03)) })),
    lastActivityAt: nowIso(),
    faceSearch: faceSearchOn[e.id] === false ? null : {
      searches: Math.round(people * 0.34), failed: Math.round(people * 0.03), guestsFound: Math.round(people * 0.27),
      photosFound: Math.round(people * 0.27 * 6.4), updates: Math.round(people * 0.12), downloads: Math.round(people * 0.27 * 2.2), likes: Math.round(people * 0.27 * 1.1),
    },
  }
}

const DEMO_OWNER = '00000000-0000-0000-0000-000000000001'

async function handle(method: string, url: URL, body: unknown): Promise<Response> {
  const path = url.pathname
  const q = url.searchParams
  let m: RegExpMatchArray | null

  if (method === 'POST' && path === '/api/auth/login') {
    const email = (body as { email?: string })?.email || 'demo@mcreatik.com'
    return json({ token: 'demo', expiresAt: new Date(Date.now() + 12 * 3_600_000).toISOString(), email, displayName: 'Demo', role: 'SUPER_ADMIN', mustChangePassword: false })
  }

  // ---- public ----
  if ((m = path.match(/^\/api\/public\/events\/([^/]+)\/find-me$/)) && method === 'POST') {
    const e = events.find((x) => x.slug === decodeURIComponent(m![1]))
    if (!e || e.status === 'DRAFT' || e.status === 'ARCHIVED') return notFound()
    // Demo: any selfie "matches" a few photos (the real server compares faces; the selfie is never stored).
    const found = e.photos.filter((p) => !p.hidden).filter(looksLikeGuest).slice(0, 12)
    const matchId = uid('match')
    matches.set(matchId, { eventId: e.id, photoIds: found.map((p) => p.id), known: e.photos.length })
    return json({ photos: found.map(toPublic), count: found.length, matchId })
  }
  if ((m = path.match(/^\/api\/public\/events\/([^/]+)\/matches\/([^/]+)(\/refresh)?$/))) {
    const e = events.find((x) => x.slug === decodeURIComponent(m![1]))
    if (!e || e.status === 'DRAFT' || e.status === 'ARCHIVED') return notFound()
    const match = matches.get(decodeURIComponent(m[2]))
    if (method === 'DELETE') {
      matches.delete(decodeURIComponent(m[2]))
      return json(null, 204)
    }
    if (!match || match.eventId !== e.id) return json({ code: 'MATCH_NOT_FOUND', message: 'That match is gone' }, 404)
    if (m[3] && method === 'POST' && e.photos.length > match.known) {
      // New photos arrived since the last check: the ones that look like the guest are added.
      for (const p of e.photos) if (!match.photoIds.includes(p.id) && looksLikeGuest(p)) match.photoIds.push(p.id)
      match.known = e.photos.length
    }
    const shown = e.photos.filter((p) => !p.hidden && match.photoIds.includes(p.id))
    return json({ photos: shown.map(toPublic), count: shown.length, hasNew: e.photos.length > match.known })
  }
  if ((m = path.match(/^\/api\/admin\/events\/([^/]+)\/face-search$/))) {
    const e = events.find((x) => x.id === m![1])
    if (!e) return notFound()
    if (method === 'PUT') faceSearchOn[e.id] = !!(body as { enabled?: boolean })?.enabled
    const total = e.photos.length
    return json({ enabled: faceSearchOn[e.id] ?? true, available: true, indexed: total, total, mainPrice: 499, quickPrice: 299 })
  }
  if ((m = path.match(/^\/api\/public\/events\/([^/]+)(\/photos)?$/))) {
    const e = events.find((x) => x.slug === decodeURIComponent(m![1]))
    if (!e || e.status === 'DRAFT' || e.status === 'ARCHIVED') return notFound()
    if (!m[2]) {
      const cover = e.photos.find((p) => p.id === e.coverPhotoId)
      return json({ name: e.name, slug: e.slug, eventDate: e.eventDate, status: e.status, live: e.status === 'LIVE', coverUrl: cover?.webUrl ?? null, photoCount: e.photos.filter((p) => !p.hidden).length, faceSearch: faceSearchOn[e.id] ?? true })
    }
    const visible = e.photos.filter((p) => !p.hidden)
    const limit = Number(q.get('limit') ?? 40)
    if (q.get('after')) {
      const idx = visible.findIndex((p) => p.id === q.get('after'))
      const newer = (idx < 0 ? [] : visible.slice(0, idx)).reverse()
      return json({ photos: newer.map(toPublic), nextCursor: null })
    }
    const start = q.get('before') ? visible.findIndex((p) => p.id === q.get('before')) + 1 : 0
    const { slice, next } = page(visible, start, limit)
    return json({ photos: slice.map(toPublic), nextCursor: next ? slice[slice.length - 1].id : null })
  }

  // ---- admin ----
  if (path === '/api/admin/account' && method === 'GET') {
    return json({ email: 'demo@mcreatik.com', displayName: 'Demo', role: 'SUPER_ADMIN', mustChangePassword: false, brand: { name: 'McreatiK Studios', logoUrl: null, instagram: null, mcreatik: true, logoScale: 100, boardTheme: 'cream', phone: null, mark: { style: 'CORNER', position: 'RIGHT', size: 'SMALL', logo: true, name: false, instagram: true, phone: false } } })
  }
  // The internal documentation lives on the real server only.
  if (path.startsWith('/api/admin/docs')) return json({ code: 'FORBIDDEN', message: 'The guides are not part of the demo. In the real dashboard they are under Guides.' }, 403)
  if ((path === '/api/auth/forgot-password' || path === '/api/client/auth/forgot-password') && method === 'POST') return new Response(null, { status: 204 })
  if (path === '/api/admin/account/password' && method === 'POST') return new Response(null, { status: 204 })
  if (path === '/api/admin/studios' && method === 'GET') {
    const photos = events.reduce((n, e) => n + e.photos.length, 0)
    return json([{ id: DEMO_OWNER, name: 'Demo', email: 'demo@mcreatik.com', role: 'SUPER_ADMIN', disabled: false, mustChangePassword: false, createdAt: '2026-01-01T00:00:00Z', events: events.length, photos, storageBytes: photos * 4_000_000, brand: { name: 'McreatiK Studios', logoUrl: null, instagram: null, mcreatik: true, logoScale: 100, boardTheme: 'cream', phone: null, mark: { style: 'CORNER', position: 'RIGHT', size: 'SMALL', logo: true, name: false, instagram: true, phone: false } } },
      { id: 'demo-studio-1', name: 'Lens & Light Studio', email: 'owner@lenslight.in', role: 'STUDIO', disabled: false, mustChangePassword: false, createdAt: '2026-03-12T00:00:00Z', events: 14, photos: 5230, storageBytes: 21e9, brand: { name: 'Lens & Light Studio', logoUrl: null, instagram: 'lenslight.in', mcreatik: false, phone: '+919876543210' } },
      { id: 'demo-studio-2', name: 'Frame Stories', email: 'hello@framestories.com', role: 'STUDIO', disabled: false, mustChangePassword: true, createdAt: '2026-10-30T00:00:00Z', events: 0, photos: 0, storageBytes: 0, brand: { name: 'Frame Stories', logoUrl: null, instagram: null, mcreatik: false } }])
  }
  if (path === '/api/admin/billing/settings' && method === 'GET') {
    return json({ upiId: 'mcreatik@upi', payeeName: 'McreatiK', perEventPrice: 2999, extraEventPrice: 2999, monthlyPrice: 9999, quickPrice: 999, main2Price: 5499, main4Price: 9999, quick2Price: 1799, quick4Price: 3299, upgradePrice: 999, upgradeGuests: 500, storageGbPrice: 49, freeStorageGb: 25, freeStorageGbQuick: 10, clientSetupPrice: 499, activeMonths: 3, main2ExtraPrice: 2499, main4ExtraPrice: 2299, quick2ExtraPrice: 899, quick4ExtraPrice: 799, quickPackMainPrice: 4999, faceSearchMainPrice: 499, faceSearchQuickPrice: 299, facePackMain2Price: 500, facePackMain4Price: 1000, facePackQuick2Price: 500, facePackQuick4Price: 1000 })
  }
  if (path === '/api/admin/face-usage' && method === 'GET') {
    // A few days of made-up usage, so the demo shows the page.
    const days = Array.from({ length: 14 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, '0')}`, photosScanned: 80 + ((i * 37) % 160), facesIndexed: 120 + ((i * 53) % 240), searches: 5 + ((i * 11) % 40), photosSkipped: 30 + ((i * 17) % 60) }))
    return json({ from: '2026-11-01', to: '2026-11-25', days, events: events.slice(0, 3).map((e, i) => ({ eventId: e.id, eventName: e.name, studioName: 'Lens & Light Studio', eventType: i === 1 ? 'QUICK' : 'MAIN', eventDate: e.eventDate, paid: i !== 2, photosScanned: e.photos.length + 300 * (i + 1), facesIndexed: 900 * (i + 1), searches: 40 * (i + 1), photosSkipped: 120 * (i + 1), firstDay: '2026-11-02', lastDay: '2026-11-14' })) })
  }
  if (path === '/api/admin/billing/payments' && method === 'GET') {
    return json([{ id: 'pay-1', studioId: 'demo-studio-1', studioName: 'Lens & Light Studio', events: 1, unitPrice: 2999, amount: 2999, utr: '412345678901', status: 'PENDING', note: null, createdAt: '2026-11-11T09:30:00Z', reviewedAt: null, method: 'UPI_QR', item: 'MAIN_EVENT', eventId: null, eventName: null, plan: null }])
  }
  if (path === '/api/admin/billing/studios' && method === 'GET') {
    return json([
      { studioId: 'demo-studio-1', plan: 'MAIN_4', monthlyQuota: 4, usedThisMonth: 2, credits: 0, mainCredits: 0, quickCredits: 0, planPaidUntil: '2026-12-05', packActive: true, clientCredits: 1 },
      { studioId: 'demo-studio-2', plan: 'PER_EVENT', monthlyQuota: 0, usedThisMonth: 0, credits: 0, mainCredits: 0, quickCredits: 0, planPaidUntil: null, packActive: false, clientCredits: 0 },
    ])
  }
  if ((m = path.match(/^\/api\/admin\/events\/([^/]+)\/photos$/)) && method === 'POST' && body instanceof FormData) {
    const e = events.find((x) => x.id === m![1])
    if (!e) return notFound()
    const web = URL.createObjectURL(body.get('web') as Blob)
    const at = nowIso()
    const photo: DemoPhoto = {
      id: uid('photo'), uploaderId: null, originalFileName: String(body.get('fileName')), fileSize: Number(body.get('fileSize')),
      thumbnailUrl: URL.createObjectURL(body.get('thumbnail') as Blob), webUrl: web,
      width: Number(body.get('width')), height: Number(body.get('height')), readyAt: at, createdAt: at,
    }
    e.photos.unshift(photo)
    broadcast(e, 'PHOTO_READY', { eventId: e.id, photoId: photo.id, ...toPublic(photo) })
    notify()
    return json({ outcome: 'UPLOAD', photoId: photo.id })
  }
  if ((m = path.match(/^\/api\/public\/events\/[^/]+\/activity$/)) && method === 'POST') return new Response(null, { status: 204 })
  // Phase 2 screens in the demo: the default categories, no client logins, an empty album.
  if ((m = path.match(/^\/api\/admin\/events\/[^/]+\/categories$/)) && method === 'GET') {
    const gallery = q.get('gallery') === 'CLIENT' ? 'CLIENT' : 'GUEST'
    return json(['Couple', 'Family & Groups', 'Rituals', 'Cake cutting', 'Main event', 'Candid'].map((name, i) => ({ id: `cat-${gallery}-${i}`, name, position: i + 1, photos: 0, gallery })))
  }
  if ((m = path.match(/^\/api\/admin\/events\/[^/]+\/clients$/)) && method === 'GET') return json([])
  if ((m = path.match(/^\/api\/admin\/events\/[^/]+\/album$/)) && method === 'GET') return json({ limit: null, selected: [] })
  if ((m = path.match(/^\/api\/admin\/events\/[^/]+\/downloads$/)) && method === 'POST') {
    return json({ code: 'DEMO', message: 'ZIP downloads work in the real app (not in this demo).' }, 400)
  }
  if ((m = path.match(/^\/api\/admin\/events\/([^/]+)\/analytics$/))) {
    const e = events.find((x) => x.id === m![1])
    if (!e) return notFound()
    return json(demoAnalytics(e))
  }
  if (path === '/api/admin/events' && method === 'GET') {
    return json(events.map((e) => ({ id: e.id, name: e.name, slug: e.slug, eventDate: e.eventDate, status: e.status, galleryUrl: GALLERY_BASE + e.slug, readyPhotos: e.photos.length, guestPhotos: e.photos.length, clientPhotos: 0, createdAt: e.createdAt, ownerId: DEMO_OWNER, ownerName: 'Demo' })))
  }
  if (path === '/api/admin/events' && method === 'POST') {
    const b = body as { name: string; eventDate: string; status?: EventStatus; slug?: string }
    const base = (b.slug || b.name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
    const slug = b.slug ? base : `${base || 'event'}-${Math.random().toString(36).slice(2, 6)}`
    if (events.some((e) => e.slug === slug)) return json({ code: 'SLUG_TAKEN', message: 'This gallery address is already in use' }, 409)
    const e = addEvent(b.name, slug, b.status ?? 'UPCOMING', b.eventDate, [], 0)
    return json(detail(e), 201)
  }
  if ((m = path.match(/^\/api\/admin\/events\/([^/]+)(\/stats|\/photos|\/photo-facets|\/uploaders)?$/))) {
    const e = events.find((x) => x.id === m![1])
    if (!e) return notFound()
    const sub = m[2]
    if (!sub && method === 'GET') return json(detail(e))
    if (!sub && method === 'PATCH') {
      const b = body as Partial<{ name: string; status: EventStatus; coverPhotoId: string; retentionUntil: string; clearRetention: boolean }>
      if (b.name) e.name = b.name
      if (b.coverPhotoId) e.coverPhotoId = b.coverPhotoId
      if (b.clearRetention) e.retentionUntil = null
      else if (b.retentionUntil) e.retentionUntil = b.retentionUntil
      if (b.status && b.status !== e.status) {
        e.status = b.status
        broadcast(e, 'EVENT_STATUS', { eventId: e.id, status: e.status, live: e.status === 'LIVE' })
      }
      notify()
      return json(detail(e))
    }
    if (!sub && method === 'DELETE') {
      events.splice(events.indexOf(e), 1)
      return json(null, 204)
    }
    if (sub === '/stats') return json(stats(e))
    if (sub === '/photos') {
      // The demo's photos all sit in the guest gallery; the client gallery starts empty.
      let list = (q.get('gallery') === 'CLIENT' ? [] : e.photos).filter((p) =>
        (!q.get('uploaderId') || p.uploaderId === q.get('uploaderId')) &&
        (q.get('liked') === null || !!p.liked === (q.get('liked') === 'true')) &&
        (q.get('hidden') === null || !!p.hidden === (q.get('hidden') === 'true')) &&
        (!q.get('day') || p.createdAt.slice(0, 10) === q.get('day')))
      const sort = q.get('sort') ?? 'NEWEST'
      if (sort === 'OLDEST') list = [...list].reverse()
      if (sort === 'CAMERA') {
        const order = (id: string | null) => { const i = e.uploaders.findIndex((u) => u.id === id); return i < 0 ? 999 : i }
        list = [...list].reverse().sort((a, b) => order(a.uploaderId) - order(b.uploaderId))
      }
      const offset = Number(q.get('offset') ?? 0)
      const limit = Number(q.get('limit') ?? 60)
      const { slice, next } = page(list, offset, limit)
      return json({ photos: slice.map(toAdmin), nextOffset: next ? offset + limit : null })
    }
    if (sub === '/photo-facets') {
      const days = new Map<string, number>()
      for (const p of e.photos) days.set(p.createdAt.slice(0, 10), (days.get(p.createdAt.slice(0, 10)) ?? 0) + 1)
      return json({
        days: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, photos]) => ({ day, photos })),
        liked: e.photos.filter((p) => p.liked).length, hidden: e.photos.filter((p) => p.hidden).length,
      })
    }
    if (sub === '/uploaders' && method === 'POST') {
      const u = makeUploaders([(body as { name: string }).name])[0]
      u.lastSeenAt = 0
      e.uploaders.push(u)
      return json(credentials(u), 201)
    }
  }
  if ((m = path.match(/^\/api\/admin\/uploaders\/([^/]+)(\/rotate-token)?$/))) {
    const e = events.find((x) => x.uploaders.some((u) => u.id === m![1]))
    const u = e?.uploaders.find((x) => x.id === m![1])
    if (!e || !u) return notFound()
    if (m[2]) return json(credentials(u))
    if (method === 'DELETE') {
      e.uploaders.splice(e.uploaders.indexOf(u), 1)
      e.photos.forEach((p) => p.uploaderId === u.id && (p.uploaderId = null))
      return json(null, 204)
    }
  }
  if ((m = path.match(/^\/api\/admin\/events\/([^/]+)\/photos\/bulk$/)) && method === 'POST') {
    const e = events.find((x) => x.id === m![1])
    if (!e) return notFound()
    const b = body as { photoIds: string[]; action: 'LIKE' | 'UNLIKE' | 'HIDE' | 'SHOW' | 'DELETE' }
    const picked = e.photos.filter((p) => b.photoIds.includes(p.id))
    for (const p of picked) {
      if (b.action === 'LIKE' || b.action === 'UNLIKE') p.liked = b.action === 'LIKE'
      if ((b.action === 'HIDE' || b.action === 'SHOW') && (b.action === 'HIDE') !== !!p.hidden) {
        p.hidden = b.action === 'HIDE'
        if (p.hidden && e.coverPhotoId === p.id) e.coverPhotoId = null
        if (p.hidden) broadcast(e, 'PHOTO_REMOVED', { eventId: e.id, photoId: p.id })
        else broadcast(e, 'PHOTO_READY', { eventId: e.id, photoId: p.id, ...toPublic(p) })
      }
      if (b.action === 'DELETE') {
        e.photos.splice(e.photos.indexOf(p), 1)
        if (e.coverPhotoId === p.id) e.coverPhotoId = null
        broadcast(e, 'PHOTO_REMOVED', { eventId: e.id, photoId: p.id })
      }
    }
    notify()
    return json({ changed: picked.length })
  }
  if ((m = path.match(/^\/api\/admin\/photos\/([^/]+)(\/original)?$/))) {
    const e = events.find((x) => x.photos.some((p) => p.id === m![1]))
    const p = e?.photos.find((x) => x.id === m![1])
    if (!e || !p) return notFound()
    if (m[2]) return json({ url: p.webUrl })
    if (method === 'PATCH') {
      const b = body as { hidden?: boolean; liked?: boolean }
      if (b.liked !== undefined) p.liked = b.liked
      if (b.hidden !== undefined && b.hidden !== !!p.hidden) {
        p.hidden = b.hidden
        if (p.hidden && e.coverPhotoId === p.id) e.coverPhotoId = null
        if (p.hidden) broadcast(e, 'PHOTO_REMOVED', { eventId: e.id, photoId: p.id })
        else broadcast(e, 'PHOTO_READY', { eventId: e.id, photoId: p.id, ...toPublic(p) })
      }
      notify()
      return json(toAdmin(p))
    }
    if (method === 'DELETE') {
      e.photos.splice(e.photos.indexOf(p), 1)
      if (e.coverPhotoId === p.id) e.coverPhotoId = null
      broadcast(e, 'PHOTO_REMOVED', { eventId: e.id, photoId: p.id })
      notify()
      return json(null, 204)
    }
  }
  return notFound()
}

export function installDemoBackend() {
  seed()
  const realFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!href.startsWith(API_BASE_URL)) return realFetch(input, init)
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = init?.body instanceof FormData ? init.body : typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : undefined
    await new Promise((r) => setTimeout(r, 120)) // feel of a real network
    return handle(method, new URL(href), body)
  }
  ;(window as unknown as { EventSource: unknown }).EventSource = DemoEventSource
  setInterval(tick, 3_000)
  setInterval(arrive, ARRIVAL_MS)
  setTimeout(() => {
    outageCycle()
    setInterval(outageCycle, 110_000)
  }, 40_000)
}
