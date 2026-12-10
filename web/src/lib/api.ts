import type { PreparedPhoto } from '../admin/prepareUpload'
import type { Account, AdminPhoto, AdminPhotoPage, AdminPhotoQuery, AlbumSelection, BillingSettings, BillingSummary, Brand, Category, EventClient, Gallery, MarkSettings, EventDetail, EventPayment, EventStats, EventStatus, EventSummary, FaceSearchStatus, FaceUsage, FindMeResult, MatchResult, EventType, DocPage, DocPageSummary, GuestAnalytics, HqRequest, HqRequestInput, LoginResponse, OriginalUploadSession, PhotoFacets, Plan, PlanStatus, PreparedZip, PublicEvent, PublicPhotoPage, Prices, PublicPricing, Purchase, Studio, StoragePlans, StudioBilling, UploaderCredentials } from './types'

export type BulkPhotoAction = 'LIKE' | 'UNLIKE' | 'HIDE' | 'SHOW' | 'DELETE'

export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '')

/** Starts a prepared ZIP download; the server sends it as a file, so this page stays open. */
export function openZip(zip: { path: string }) {
  window.location.assign(`${API_BASE_URL}${zip.path}`)
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

type TokenProvider = () => string | null
let tokenProvider: TokenProvider = () => null
/** Called with the token the rejected request carried, so a late 401 never logs out a newer, refreshed session. */
let onUnauthorized: (rejectedToken: string | null) => void = () => {}
/** Runs before every logged-in request: swaps a token that is getting old for a fresh one (sliding session). */
let beforeAuthRequest: () => Promise<void> = async () => {}

export function configureAuth(provider: TokenProvider, unauthorized: (rejectedToken: string | null) => void, beforeRequest?: () => Promise<void>) {
  tokenProvider = provider
  onUnauthorized = unauthorized
  beforeAuthRequest = beforeRequest ?? (async () => {})
}

async function request<T>(path: string, init: RequestInit = {}, auth = false): Promise<T> {
  const headers = new Headers(init.headers)
  // JSON bodies are strings; FormData (photo uploads) sets its own multipart Content-Type.
  if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  let sent: string | null = null
  if (auth) {
    if (!path.endsWith('/account/refresh')) await beforeAuthRequest()
    sent = tokenProvider()
    if (sent) headers.set('Authorization', `Bearer ${sent}`)
  }
  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers })
  if (response.status === 401 && auth) onUnauthorized(sent)
  if (!response.ok) {
    let code = 'HTTP_' + response.status
    let message = response.statusText || 'Request failed'
    try {
      const body = await response.json()
      code = body.code ?? code
      message = body.message ?? message
    } catch {
      // non-JSON error body
    }
    throw new ApiError(response.status, code, message)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

const json = (body: unknown) => JSON.stringify(body)

/** Fetches a logged-in file (a documentation screenshot) as a Blob, for an object URL. */
async function requestBlob(path: string): Promise<Blob> {
  const headers = new Headers()
  await beforeAuthRequest()
  const token = tokenProvider()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(`${API_BASE_URL}${path}`, { headers })
  if (response.status === 401) onUnauthorized(token)
  if (!response.ok) throw new ApiError(response.status, 'HTTP_' + response.status, response.statusText || 'Request failed')
  return response.blob()
}

/**
 * A backend from before the packages (the website deploys first) sends no prices or typed credits: fill them in, so
 * the dashboard keeps working until the backend is updated.
 */
function fallbackPrices(b: BillingSummary): Prices {
  return {
    main: b.unitPrice, quick: b.unitPrice, main2: b.monthlyPrice, main4: b.monthlyPrice, quick2: b.monthlyPrice,
    quick4: b.monthlyPrice, upgrade: 0, upgradeGuests: 200, storageGb: 15, freeStorageGb: 25, freeStorageGbQuick: 10, clientSetup: 250, activeMonths: 3,
    main2Extra: 1499, main4Extra: 999, quick2Extra: 999, quick4Extra: 799, quickPackMain: 1499,
  }
}

export function withBillingDefaults(b: BillingSummary): BillingSummary {
  return {
    ...b,
    mainCredits: b.mainCredits ?? b.credits ?? 0,
    quickCredits: b.quickCredits ?? 0,
    carryOver: b.carryOver ?? 0,
    packActive: b.packActive ?? b.plan === 'MONTHLY',
    planPaidUntil: b.planPaidUntil ?? null,
    clientCredits: b.clientCredits ?? 0,
    prices: { ...fallbackPrices(b), ...(b.prices as Partial<Prices> | undefined) },
    quickUnitPrice: b.quickUnitPrice ?? b.prices?.quick ?? b.unitPrice,
  }
}

// ---- Guest API ----

export const publicApi = {
  pricing: () => request<PublicPricing>('/api/public/pricing'),
  event: (slug: string) => request<PublicEvent>(`/api/public/events/${encodeURIComponent(slug)}`),
  photos: (slug: string, opts: { before?: string; after?: string; limit?: number; category?: string | null } = {}) => {
    const q = new URLSearchParams()
    if (opts.category) q.set('category', opts.category)
    if (opts.before) q.set('before', opts.before)
    if (opts.after) q.set('after', opts.after)
    if (opts.limit) q.set('limit', String(opts.limit))
    const qs = q.toString()
    return request<PublicPhotoPage>(`/api/public/events/${encodeURIComponent(slug)}/photos${qs ? `?${qs}` : ''}`)
  },
  categories: (slug: string) => request<Category[]>(`/api/public/events/${encodeURIComponent(slug)}/categories`),
  /** "Find my photos": the guest's selfie (a JPEG, already resized) in, the photos they appear in out. */
  findMe: (slug: string, selfie: Blob, visitorId: string) => {
    const form = new FormData()
    form.append('selfie', selfie, 'selfie.jpg')
    form.append('visitorId', visitorId) // keys the per-person search limit and labels the studio's stats
    return request<FindMeResult>(`/api/public/events/${encodeURIComponent(slug)}/find-me`, { method: 'POST', body: form })
  },
  /** "Remember me": the photos of a remembered match (a database lookup, no cost). 404 when it is gone. */
  match: (slug: string, matchId: string) =>
    request<MatchResult>(`/api/public/events/${encodeURIComponent(slug)}/matches/${encodeURIComponent(matchId)}`),
  /** "Update my photos": looks again only if new photos were scanned. */
  refreshMatch: (slug: string, matchId: string, visitorId: string) =>
    request<MatchResult>(`/api/public/events/${encodeURIComponent(slug)}/matches/${encodeURIComponent(matchId)}/refresh?visitorId=${encodeURIComponent(visitorId)}`, { method: 'POST' }),
  /** "Forget me". */
  forgetMatch: (slug: string, matchId: string) =>
    request<void>(`/api/public/events/${encodeURIComponent(slug)}/matches/${encodeURIComponent(matchId)}`, { method: 'DELETE' }),
  requestHq: (slug: string, body: HqRequestInput) =>
    request<void>(`/api/public/events/${encodeURIComponent(slug)}/hq-requests`, { method: 'POST', body: json(body) }),
  streamUrl: (slug: string) => `${API_BASE_URL}/api/public/events/${encodeURIComponent(slug)}/stream`,
}

// ---- Admin API ----

export interface CreateEventInput {
  name: string
  eventDate: string
  status?: EventStatus
  slug?: string
  /** Super admin only: create the event for this studio. */
  ownerId?: string
  /** MAIN (default) or QUICK. */
  eventType?: EventType
}

export interface UpdateEventInput {
  name?: string
  slug?: string
  eventDate?: string
  status?: EventStatus
  coverPhotoId?: string
  retentionUntil?: string
  clearRetention?: boolean
  /** The studio's logo on photos guests download and share. */
  watermark?: boolean
}

export const adminApi = {
  /** McreatiK only: the internal documentation (the server refuses everyone else with 403). */
  docs: () => request<DocPageSummary[]>('/api/admin/docs', {}, true),
  doc: (slug: string) => request<DocPage>(`/api/admin/docs/${encodeURIComponent(slug)}`, {}, true),
  docImage: (name: string) => requestBlob(`/api/admin/docs/images/${encodeURIComponent(name)}`),
  /** The studio's own logo file, through the API (for the printed board). */
  accountLogo: () => requestBlob('/api/admin/account/logo'),
  /** The logo of the studio that owns an event (for its printed cards). */
  eventLogo: (eventId: string) => requestBlob(`/api/admin/events/${encodeURIComponent(eventId)}/logo`),
  /** Emails a temporary password if the account exists; the answer is the same either way. */
  forgotPassword: (email: string) =>
    request<void>('/api/auth/forgot-password', { method: 'POST', body: json({ email }) }),
  /** McreatiK only: turn the guests' gallery and the couple's gallery on or off. */
  setGalleryAccess: (eventId: string, access: { liveGallery?: boolean; clientGallery?: boolean }) =>
    request<EventDetail>(`/api/admin/events/${eventId}/access`, { method: 'PATCH', body: json(access) }, true),
  /** Which extra sign-in buttons to show: the Google client ID, or null while Google sign-in is off. */
  authProviders: () => request<{ googleClientId: string | null }>('/api/auth/providers'),
  /** "Continue with Google": the Google credential (ID token) for an existing account. 404 NO_ACCOUNT: send to signup. */
  googleSignIn: (credential: string) => request<LoginResponse>('/api/auth/google', { method: 'POST', body: json({ credential }) }),
  login: (email: string, password: string) =>
    request<LoginResponse>('/api/auth/login', { method: 'POST', body: json({ email, password }) }),
  /** Studio signup: which channels can carry the code (EMAIL now, WHATSAPP once connected) and the free events. */
  signupOptions: () => request<{ channels: ('EMAIL' | 'WHATSAPP')[]; freeEvents: number }>('/api/auth/signup'),
  sendSignupCode: (to: string, channel: 'EMAIL' | 'WHATSAPP' = 'EMAIL') =>
    request<{ channel: string; sentTo: string; expiresInSeconds: number; resendInSeconds: number }>('/api/auth/signup/code', { method: 'POST', body: json({ to, channel }) }),
  signup: (input: { email: string; code?: string; googleCredential?: string; studioName: string; password: string; whatsapp?: string; city?: string }) =>
    request<LoginResponse>('/api/auth/signup', { method: 'POST', body: json(input) }),
  events: () => request<EventSummary[]>('/api/admin/events', {}, true),
  createEvent: (input: CreateEventInput) =>
    request<EventDetail>('/api/admin/events', { method: 'POST', body: json(input) }, true),
  event: (id: string) => request<EventDetail>(`/api/admin/events/${id}`, {}, true),
  updateEvent: (id: string, input: UpdateEventInput) =>
    request<EventDetail>(`/api/admin/events/${id}`, { method: 'PATCH', body: json(input) }, true),
  deleteEvent: (id: string) => request<void>(`/api/admin/events/${id}`, { method: 'DELETE' }, true),
  /** Deletes a finished event's photos to free storage; confirmName must be the event's name. Cannot be undone. */
  deleteEventPhotos: (id: string, confirmName: string) =>
    request<void>(`/api/admin/events/${id}/delete-photos`, { method: 'POST', body: json({ confirmName }) }, true),
  stats: (id: string) => request<EventStats>(`/api/admin/events/${id}/stats`, {}, true),
  photos: (id: string, query: AdminPhotoQuery = {}) => {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') q.set(k, String(v))
    const qs = q.toString()
    return request<AdminPhotoPage>(`/api/admin/events/${id}/photos${qs ? `?${qs}` : ''}`, {}, true)
  },
  photoFacets: (id: string, gallery?: Gallery) =>
    request<PhotoFacets>(`/api/admin/events/${id}/photo-facets${gallery ? `?gallery=${gallery}` : ''}`, {}, true),
  updatePhoto: (photoId: string, input: { hidden?: boolean; liked?: boolean }) =>
    request<AdminPhoto>(`/api/admin/photos/${photoId}`, { method: 'PATCH', body: json(input) }, true),
  /** Dashboard upload: the browser-made gallery and thumbnail JPEGs plus the original's details. */
  uploadPhoto: (eventId: string, file: File, p: PreparedPhoto, withOriginal = false, categoryId?: string, gallery?: Gallery) => {
    const form = new FormData()
    form.append('web', p.web, 'web.jpg')
    form.append('thumbnail', p.thumbnail, 'thumb.jpg')
    form.append('fileName', file.name)
    form.append('fileSize', String(file.size))
    form.append('mimeType', file.type)
    form.append('checksumSha256', p.checksumSha256)
    form.append('width', String(p.width))
    form.append('height', String(p.height))
    if (p.capturedAt) form.append('capturedAt', p.capturedAt)
    if (withOriginal) form.append('original', 'true')
    if (categoryId) form.append('categoryId', categoryId)
    if (gallery) form.append('gallery', gallery)
    return request<{ outcome: 'UPLOAD' | 'DUPLICATE'; photoId: string }>(`/api/admin/events/${eventId}/photos`, { method: 'POST', body: form }, true)
  },
  /** Original-quality upload, step 1: where to PUT the full file (straight to storage, not through the server). */
  originalUpload: (eventId: string, file: File, checksumSha256: string, categoryId?: string, gallery?: Gallery) =>
    request<OriginalUploadSession>(`/api/admin/events/${eventId}/original-uploads`, {
      method: 'POST',
      body: json({ fileName: file.name, fileSize: file.size, mimeType: file.type, checksumSha256, categoryId: categoryId ?? null, gallery: gallery ?? null }),
    }, true),
  /** For a photo already in the gallery: keep the original that was just PUT. */
  attachOriginal: (eventId: string, photoId: string) =>
    request<void>(`/api/admin/events/${eventId}/photos/${photoId}/original`, { method: 'POST' }, true),
  categories: (eventId: string, gallery?: Gallery) =>
    request<Category[]>(`/api/admin/events/${eventId}/categories${gallery ? `?gallery=${gallery}` : ''}`, {}, true),
  createCategory: (eventId: string, name: string, gallery?: Gallery) =>
    request<Category>(`/api/admin/events/${eventId}/categories`, { method: 'POST', body: json({ name, gallery }) }, true),
  renameCategory: (eventId: string, categoryId: string, name: string) =>
    request<void>(`/api/admin/events/${eventId}/categories/${categoryId}`, { method: 'PATCH', body: json({ name }) }, true),
  deleteCategory: (eventId: string, categoryId: string) =>
    request<void>(`/api/admin/events/${eventId}/categories/${categoryId}`, { method: 'DELETE' }, true),
  /** categoryId null: back to "not sorted". */
  assignCategory: (eventId: string, photoIds: string[], categoryId: string | null) =>
    request<{ moved: number }>(`/api/admin/events/${eventId}/photos/category`, { method: 'POST', body: json({ photoIds, categoryId }) }, true),
  /** Like, hide or delete many photos of one event at once (Select mode). */
  bulkPhotos: (eventId: string, photoIds: string[], action: BulkPhotoAction) =>
    request<{ changed: number }>(`/api/admin/events/${eventId}/photos/bulk`, { method: 'POST', body: json({ photoIds, action }) }, true),
  clients: (eventId: string) => request<EventClient[]>(`/api/admin/events/${eventId}/clients`, {}, true),
  createClient: (eventId: string, input: { name: string; email: string; password: string; phone?: string }) =>
    request<EventClient>(`/api/admin/events/${eventId}/clients`, { method: 'POST', body: json(input) }, true),
  updateClient: (eventId: string, clientId: string, input: { newPassword?: string; disabled?: boolean; phone?: string }) =>
    request<void>(`/api/admin/events/${eventId}/clients/${clientId}`, { method: 'PATCH', body: json(input) }, true),
  deleteClient: (eventId: string, clientId: string) =>
    request<void>(`/api/admin/events/${eventId}/clients/${clientId}`, { method: 'DELETE' }, true),
  /** Several photos (or the couple's whole album selection) as one ZIP; open it with {@link openZip}. */
  prepareZip: (eventId: string, input: { photoIds?: string[]; album?: boolean }) =>
    request<PreparedZip>(`/api/admin/events/${eventId}/downloads`, { method: 'POST', body: json(input) }, true),
  album: (eventId: string) => request<AlbumSelection>(`/api/admin/events/${eventId}/album`, {}, true),
  setAlbumLimit: (eventId: string, limit: number | null) =>
    request<void>(`/api/admin/events/${eventId}/album`, { method: 'PUT', body: json({ limit }) }, true),
  deletePhoto: (photoId: string) => request<void>(`/api/admin/photos/${photoId}`, { method: 'DELETE' }, true),
  originalUrl: (photoId: string) => request<{ url: string }>(`/api/admin/photos/${photoId}/original`, {}, true),
  createUploader: (eventId: string, name: string) =>
    request<UploaderCredentials>(`/api/admin/events/${eventId}/uploaders`, { method: 'POST', body: json({ name }) }, true),
  rotateUploader: (uploaderId: string) =>
    request<UploaderCredentials>(`/api/admin/uploaders/${uploaderId}/rotate-token`, { method: 'POST' }, true),
  updateAccount: (input: { displayName?: string; instagram?: string; phone?: string; logoScale?: number; boardTheme?: 'cream' | 'dark' | 'white'; mark?: Partial<MarkSettings> }) =>
    request<Account>('/api/admin/account', { method: 'PATCH', body: json(input) }, true),
  uploadLogo: (png: Blob) => {
    const form = new FormData()
    form.append('logo', png, 'logo.png')
    return request<Account>('/api/admin/account/logo', { method: 'POST', body: form }, true)
  },
  removeLogo: () => request<Account>('/api/admin/account/logo', { method: 'DELETE' }, true),
  hqRequests: (eventId: string) => request<HqRequest[]>(`/api/admin/events/${eventId}/hq-requests`, {}, true),
  setHqDone: (eventId: string, id: string, done: boolean) =>
    request<void>(`/api/admin/events/${eventId}/hq-requests/${id}`, { method: 'PATCH', body: json({ done }) }, true),
  analytics: (eventId: string) => request<GuestAnalytics>(`/api/admin/events/${eventId}/analytics`, {}, true),
  /** McreatiK sets up a studio's branding (onboarding). */
  updateStudioBranding: (studioId: string, input: { displayName?: string; instagram?: string; phone?: string; logoScale?: number; boardTheme?: 'cream' | 'dark' | 'white'; mark?: Partial<MarkSettings> }) =>
    request<Brand>(`/api/admin/studios/${studioId}/branding`, { method: 'PATCH', body: json(input) }, true),
  uploadStudioLogo: (studioId: string, png: Blob) => {
    const form = new FormData()
    form.append('logo', png, 'logo.png')
    return request<Brand>(`/api/admin/studios/${studioId}/logo`, { method: 'POST', body: form }, true)
  },
  removeStudioLogo: (studioId: string) => request<Brand>(`/api/admin/studios/${studioId}/logo`, { method: 'DELETE' }, true),
  billing: () => request<BillingSummary>('/api/admin/billing', {}, true).then(withBillingDefaults),
  /** The server's price for a purchase (a plan change credits the unused days of the current plan). */
  quote: (p: Purchase) => request<{ amount: number; unitPrice: number }>('/api/admin/billing/quote', { method: 'POST', body: json(p) }, true),
  planStatus: () => request<PlanStatus>('/api/admin/billing/plan', {}, true),
  storagePlans: () => request<StoragePlans>('/api/admin/billing/storage-plans', {}, true),
  updateStoragePlans: (p: StoragePlans) =>
    request<StoragePlans>('/api/admin/billing/storage-plans', { method: 'PUT', body: json(p) }, true),
  /** The studio paid by UPI: what it bought is usable at once, McreatiK checks the transaction later. */
  payByUpi: (purchase: Purchase, utr: string) =>
    request<EventPayment>('/api/admin/billing/payments', { method: 'POST', body: json({ ...purchase, utr }) }, true),
  payments: (status?: EventPayment['status']) =>
    request<EventPayment[]>(`/api/admin/billing/payments${status ? `?status=${status}` : ''}`, {}, true),
  approvePayment: (id: string) => request<void>(`/api/admin/billing/payments/${id}/approve`, { method: 'POST' }, true),
  rejectPayment: (id: string, note?: string) =>
    request<void>(`/api/admin/billing/payments/${id}/reject`, { method: 'POST', body: json({ note: note ?? null }) }, true),
  studioBilling: () => request<StudioBilling[]>('/api/admin/billing/studios', {}, true),
  updateStudioBilling: (studioId: string, input: { plan?: Plan; monthlyQuota?: number; addCredits?: number; addQuickCredits?: number; addClientCredits?: number; planPaidUntil?: string; extraStorageGb?: number }) =>
    request<StudioBilling>(`/api/admin/billing/studios/${studioId}`, { method: 'PATCH', body: json(input) }, true),
  faceSearch: (eventId: string) => request<FaceSearchStatus>(`/api/admin/events/${eventId}/face-search`, {}, true),
  setFaceSearch: (eventId: string, change: { enabled?: boolean; privateGallery?: boolean }) =>
    request<FaceSearchStatus>(`/api/admin/events/${eventId}/face-search`, { method: 'PUT', body: json(change) }, true),
  /** McreatiK only: what face search used on AWS in a period (dates as YYYY-MM-DD). */
  faceUsage: (from?: string, to?: string) => {
    const q = new URLSearchParams()
    if (from) q.set('from', from)
    if (to) q.set('to', to)
    return request<FaceUsage>(`/api/admin/face-usage${q.size ? `?${q}` : ''}`, {}, true)
  },
  billingSettings: () => request<BillingSettings>('/api/admin/billing/settings', {}, true),
  updateBillingSettings: (s: BillingSettings) =>
    request<BillingSettings>('/api/admin/billing/settings', { method: 'PUT', body: json(s) }, true),
  account: () => request<Account>('/api/admin/account', {}, true),
  /** A fresh token for the same account: the dashboard calls it before the current one gets old. */
  refreshSession: () => request<LoginResponse>('/api/admin/account/refresh', { method: 'POST' }, true),
  /** Returns a fresh login for this device: the change logs out every other device. */
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ token: string; expiresAt: string } | undefined>('/api/admin/account/password', { method: 'POST', body: json({ currentPassword, newPassword }) }, true),
  studios: () => request<Studio[]>('/api/admin/studios', {}, true),
  createStudio: (input: { name: string; email: string; password: string; plan?: Plan }) =>
    request<Studio>('/api/admin/studios', { method: 'POST', body: json(input) }, true),
  deleteStudio: (id: string) => request<void>(`/api/admin/studios/${id}`, { method: 'DELETE' }, true),
  updateStudio: (id: string, input: { name?: string; disabled?: boolean; newPassword?: string }) =>
    request<Studio>(`/api/admin/studios/${id}`, { method: 'PATCH', body: json(input) }, true),
  updateUploader: (uploaderId: string, changes: { name?: string; paused?: boolean }) =>
    request<void>(`/api/admin/uploaders/${uploaderId}`, { method: 'PATCH', body: json(changes) }, true),
  deleteUploader: (uploaderId: string) => request<void>(`/api/admin/uploaders/${uploaderId}`, { method: 'DELETE' }, true),
}

export const fetchPublicCategories = (slug: string) => publicApi.categories(slug)
export const requestHq = (slug: string, body: HqRequestInput) => publicApi.requestHq(slug, body)
export const fetchHqRequests = (eventId: string) => adminApi.hqRequests(eventId)
export const setHqDone = (eventId: string, id: string, done: boolean) => adminApi.setHqDone(eventId, id, done)
