export type EventStatus = 'DRAFT' | 'UPCOMING' | 'LIVE' | 'COMPLETED' | 'ARCHIVED'
export type PhotoStatus = 'QUEUED' | 'UPLOADING' | 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED'
export type UploaderStatus = 'ONLINE' | 'OFFLINE' | 'ERROR'

// ---- Public (guest) ----

/** Whose brand guests see on an event: McreatiK's built-in design, or the owning studio's name, logo and Instagram. */
export interface Brand {
  name: string
  logoUrl: string | null
  instagram: string | null
  mcreatik: boolean
  /** Poster logo size in percent of the standard size (50–200). */
  logoScale?: number
  /** Design of the printed studio board and event cards. */
  boardTheme?: 'cream' | 'dark' | 'white'
  /** Contact number for guests (e.g. +919876543210), or null. */
  phone?: string | null
  /** What the watermark on guests' downloads shows and how it looks. Absent from older servers: the defaults. */
  mark?: MarkSettings
}

/** The studio's watermark settings (Account → Studio branding → Watermark). */
export interface MarkSettings {
  style: 'CORNER' | 'STRIP'
  position: 'LEFT' | 'CENTER' | 'RIGHT'
  size: 'SMALL' | 'MEDIUM'
  logo: boolean
  name: boolean
  instagram: boolean
  phone: boolean
}

export interface PublicEvent {
  name: string
  slug: string
  eventDate: string
  status: EventStatus
  live: boolean
  coverUrl: string | null
  /** The cover's small version, shown at once while the full cover loads. Absent from older servers. */
  coverThumbnailUrl?: string | null
  photoCount: number
  brand?: Brand
  /** The studio bought "Find my photos" for this event: guests can search with a selfie. Absent from older servers. */
  faceSearch?: boolean
  /** Private gallery: guests see only the photos a selfie finds them in, never the whole gallery. */
  privateGallery?: boolean
  /** Photos guests download or share carry the studio's logo (or name). Absent from older servers: off. */
  watermark?: boolean
}

export interface PublicPhoto {
  id: string
  thumbnailUrl: string
  webUrl: string
  width: number | null
  height: number | null
  readyAt: string
  cursor: string
  /** The photo's category; absent from older servers. */
  categoryId?: string | null
  /** The camera's file name (e.g. IMG_1234.JPG); absent from older servers. */
  fileName?: string | null
}

export interface PublicPhotoPage {
  photos: PublicPhoto[]
  nextCursor: string | null
}

/** SSE payload of PHOTO_READY. */
export interface PhotoReadyMessage {
  eventId: string
  photoId: string
  thumbnailUrl: string
  webUrl: string
  width: number | null
  height: number | null
  readyAt: string
  cursor: string
  categoryId?: string | null
}

// ---- Admin ----

export type AdminRole = 'SUPER_ADMIN' | 'STUDIO'

export interface LoginResponse {
  token: string
  expiresAt: string
  email: string
  displayName: string
  role: AdminRole
  /** The super admin set this password: the studio must choose its own first. */
  mustChangePassword: boolean
}

export interface Account {
  email: string
  displayName: string
  role: AdminRole
  mustChangePassword: boolean
  brand?: Brand
}

/** A documentation page: McreatiK sees every page, a studio only the ones marked `studio`. */
export interface DocPageSummary {
  slug: string
  title: string
  group: string
  /** Shown to studio logins too (only McreatiK's list has pages without it). */
  studio?: boolean
}

export interface DocPage extends DocPageSummary {
  markdown: string
  reviewedOn: string
}

/** A login on the super admin's Studios page (McreatiK itself is listed too, as SUPER_ADMIN). */
export interface Studio {
  id: string
  name: string
  email: string
  role: AdminRole
  disabled: boolean
  mustChangePassword: boolean
  createdAt: string
  events: number
  photos: number
  storageBytes: number
  /** What guests see on this studio's galleries and posters. */
  brand?: Brand
}

export interface EventSummary {
  id: string
  name: string
  slug: string
  eventDate: string
  status: EventStatus
  galleryUrl: string
  /** Ready photos in both galleries (guest + client); show the two numbers, not this one. */
  readyPhotos: number
  guestPhotos: number
  clientPhotos: number
  createdAt: string
  ownerId: string
  /** The studio that owns the event (shown to the super admin). */
  ownerName: string | null
  eventType?: EventType
}

export interface EventDetail {
  id: string
  name: string
  slug: string
  eventDate: string
  startTime: string | null
  endTime: string | null
  status: EventStatus
  coverPhotoId: string | null
  coverUrl: string | null
  galleryUrl: string
  retentionUntil: string | null
  createdAt: string
  updatedAt: string
  ownerId: string
  ownerName: string | null
  brand?: Brand
  /** McreatiK (super admin) can turn these off; the studio only sees them. */
  liveGalleryEnabled?: boolean
  clientGalleryEnabled?: boolean
  /** Why a studio cannot turn the gallery on right now (null: it can). */
  liveGalleryBlocked?: string | null
  clientGalleryBlocked?: string | null
  eventType?: EventType
  /** Open until this day (null: no end); deleted on retentionUntil. */
  activeUntil?: string | null
  /** GB this event may use, and what it uses now (bytes). */
  storageQuotaGb?: number
  storageBytes?: number
  /** The couple's gallery is waiting for storage to be bought. */
  storageLocked?: boolean
  expired?: boolean
  /** The studio's logo on photos guests download and share (on by default). */
  watermark?: boolean
  /** A new studio's free trial event (5 GB, open 14 days, no Find my photos) until the studio takes a plan. */
  freeTrial?: boolean
}

/** The camera itself (its FTP session), apart from the laptop: UNKNOWN for an older uploader app. */
export type CameraState = 'CONNECTED' | 'NOT_CONNECTED' | 'UNKNOWN'

export interface UploaderStats {
  id: string
  name: string
  status: UploaderStatus
  lastSeenAt: string | null
  deviceIdentifier: string | null
  tokenPrefix: string
  photosUploaded: number
  photosReady: number
  queuePending: number
  queueFailed: number
  lastError: string | null
  lastUploadAt: string | null
  /** Optional so older mocks still type-check; the server always sends them. */
  camera?: CameraState
  cameraLastPhotoAt?: string | null
  /** Privacy pause: the camera's new photos stay on the laptop and none reach the gallery. */
  paused: boolean
}

export interface AdminPhoto {
  id: string
  uploaderId: string | null
  originalFileName: string
  status: PhotoStatus
  failureReason: string | null
  fileSize: number
  width: number | null
  height: number | null
  thumbnailUrl: string | null
  webUrl: string | null
  capturedAt: string | null
  uploadedAt: string | null
  readyAt: string | null
  createdAt: string
  /** False when the uploader prepared the web/thumbnail versions and the original stayed on the laptop. */
  originalAvailable: boolean
  /** Kept in the dashboard but not shown to guests. */
  hidden: boolean
  /** The photographer's pick. */
  liked: boolean
  /** The studio's category (Couple, Cake cutting…); null = not sorted. */
  categoryId: string | null
  /** Guest gallery (compressed) or Client gallery (full quality). Older servers omit it: guest. */
  gallery?: Gallery
  /** The couple selected it for the album. */
  selected: boolean
}

export interface AdminPhotoPage {
  photos: AdminPhoto[]
  /** Pass back as `offset` for the next page; null when there are no more. */
  nextOffset: number | null
}

export type AdminPhotoSort = 'NEWEST' | 'OLDEST' | 'CAMERA'

/** The two galleries of an event: compressed photos for guests, full quality for the client. */
export type Gallery = 'GUEST' | 'CLIENT'

export interface AdminPhotoQuery {
  /** Which gallery to list (the server defaults to GUEST, or CLIENT on client-type events). */
  gallery?: Gallery
  sort?: AdminPhotoSort
  uploaderId?: string
  liked?: boolean
  hidden?: boolean
  /** yyyy-mm-dd, the day the photo was taken */
  day?: string
  /** A category id, or "none" for photos not sorted yet. */
  category?: string
  /** Only photos the couple selected for the album. */
  selected?: boolean
  /** Part of the camera's file name, any case. */
  q?: string
  offset?: number
  limit?: number
}

export interface PhotoFacets {
  days: { day: string; photos: number }[]
  liked: number
  hidden: number
}

export interface EventStats {
  /** Every row, unfinished and failed ones included: never shown as "the photo count". */
  totalPhotos: number
  readyPhotos: number
  /** Ready photos per gallery (hidden ones included): exactly what was uploaded there. */
  guestPhotos: number
  clientPhotos: number
  inProgressPhotos: number
  failedPhotos: number
  storageBytes: number
  activeUploaders: number
  latestPhoto: AdminPhoto | null
  uploaders: UploaderStats[]
  hiddenPhotos: number
  likedPhotos: number
}

export interface UploaderCredentials {
  uploaderId: string
  name: string
  token: string
  connectionCode: string
}

export interface TopPhoto {
  photoId: string
  thumbnailUrl: string | null
  fileName: string
  views: number
  downloads: number
  likes?: number
}

/** A guest's request for the full-quality version of a photo. */
export interface HqRequest {
  id: string
  photoId: string
  thumbnailUrl: string | null
  fileName: string
  name: string | null
  contact: string
  kind: 'EMAIL' | 'WHATSAPP'
  done: boolean
  createdAt: string
}

export interface HqRequestInput {
  photoId: string
  name?: string
  contact: string
  visitorId: string
}

/** Anonymous guest activity on an event's gallery (dashboard analytics). */
export interface GuestAnalytics {
  totals: {
    people: number
    qrScans: number
    visits: number
    photoViews: number
    downloads: number
    downloaders: number
    shares: number
    instagramClicks: number
    /** Taps on the studio's WhatsApp / call buttons. */
    contacts?: number
    likes?: number
  }
  /** Hours with activity, India time, e.g. "2026-10-31T19:00". */
  hours: { hour: string; people: number; photoViews: number; downloads: number }[]
  topPhotos: TopPhoto[]
  mostLiked?: TopPhoto[]
  mostDownloaded?: TopPhoto[]
  mostViewed?: TopPhoto[]
  lastActivityAt: string | null
  /** "Find my photos" numbers; only present when the event has the add-on. */
  faceSearch?: FaceSearchStats | null
}

export interface FaceSearchStats {
  searches: number
  /** Searches that failed (no face, unreadable photo). */
  failed: number
  /** Guests who found at least one photo. */
  guestsFound: number
  photosFound: number
  /** "Update my photos" taps that searched again. */
  updates: number
  /** Downloads and likes of photos opened from the face results. */
  downloads: number
  likes: number
}

/** Where the browser PUTs a full-quality original (see adminApi.originalUpload). */
export interface OriginalUploadSession {
  outcome: 'UPLOAD' | 'DUPLICATE'
  photoId: string
  upload: { url: string; method: string; headers: Record<string, string>; expiresAt: string } | null
  /** False when the photo is already in the gallery and only needs its original. */
  needsVersions: boolean
}

/** A photo category of an event (Couple, Family & Groups, …), with how many photos it holds. */
export interface Category {
  id: string
  name: string
  position: number
  photos: number
  /** Which gallery the category belongs to (older servers omit it: guest). */
  gallery?: Gallery
}

/** The couple's login to their event's photos. */
export interface EventClient {
  id: string
  name: string
  email: string
  /** WhatsApp number, to send the login again. */
  phone?: string | null
  mustChangePassword: boolean
  disabled: boolean
  createdAt: string
  lastLoginAt: string | null
}

/** A ZIP of several photos, ready to open (the link works for 30 minutes). */
export interface PreparedZip {
  path: string
  /** Polled for the percentage shown in the app. */
  progressPath: string
  photos: number
  fileName: string
}

/** WAITING: link not opened yet; QUEUED: other downloads first; RUNNING; DONE; FAILED (stopped). */
export interface ZipProgress {
  state: 'WAITING' | 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED'
  done: number
  total: number
  percent: number
}

export interface AlbumSelection {
  /** Max photos the couple may select; null = no limit. */
  limit: number | null
  selected: { photoId: string; fileName: string; thumbnailUrl: string | null; selectedAt: string; selectedBy: string | null; categoryId: string | null }[]
}

/** STARTER, PRO, STUDIO: the monthly storage plans sold now (unlimited events, one storage pool). PER_EVENT,
 *  MAIN_2 … QUICK_4 and MONTHLY: older plans, still honoured for studios already on them. */
export type Plan = 'PER_EVENT' | 'MAIN_2' | 'MAIN_4' | 'QUICK_2' | 'QUICK_4' | 'MONTHLY' | 'UNLIMITED' | 'STARTER' | 'PRO' | 'STUDIO'

export type StoragePlan = 'STARTER' | 'PRO' | 'STUDIO'

/** Prices (₹ a month) and storage (GB) of the three monthly plans. A year costs 10 months. */
export interface StoragePlans {
  starterPrice: number
  proPrice: number
  studioPrice: number
  starterGb: number
  proGb: number
  studioGb: number
  /** Events a month that may switch on Find my photos with Pro / Studio (0 = no limit). Starter has none. */
  proFaceEvents?: number
  studioFaceEvents?: number
}

/** The logged-in studio's storage plan right now. */
export interface PlanStatus {
  plan: Plan
  /** On one of the monthly storage plans. */
  storagePlan: boolean
  /** Paid up: uploads and new events are allowed. */
  active: boolean
  paidUntil: string | null
  usedBytes: number
  /** The plan's GB plus any extra McreatiK gave; 0 when not on a storage plan. */
  limitGb: number
  extraGb: number
  /** After the plan ends: galleries go offline on this day, and photos are deleted on deleteOn. */
  offlineOn: string | null
  deleteOn: string | null
  plans: StoragePlans
  free: boolean
}

/** MAIN: weddings and big events. QUICK: up to ~200 guests. CLIENT: a couple's gallery without a live guest gallery. */
export type EventType = 'MAIN' | 'QUICK' | 'CLIENT'

/** What a payment buys. */
/** FACE_PACK: "Find my photos" for a paid-up pack's events, month by month (quantity = months). FACE_SEARCH: the "Find my photos" add-on for one event. STORAGE: GB for one event; CLIENT_SETUP: client galleries; EXTEND: another open period for one event (per GB per month). */
export type PurchaseItem = 'MAIN_EVENT' | 'QUICK_EVENT' | 'UPGRADE' | 'PLAN' | 'STORAGE' | 'CLIENT_SETUP' | 'EXTEND' | 'STORAGE_EXTEND' | 'FACE_SEARCH' | 'FACE_PACK'

/** A purchase as the dashboard asks for it; the server sets the price. quantity: events or months. */
export interface Purchase {
  item: PurchaseItem
  quantity?: number
  eventId?: string
  plan?: Plan
  /** STORAGE: the months the gallery has left, to show the price (the server works it out itself). EXTEND: the
   *  months to keep it open (1 to 12); quantity is then the GB it holds, to show the price. CLIENT_SETUP: the
   *  months the new gallery is open (1 to 12, default 1). */
  months?: number
  /** CLIENT_SETUP: storage (GB) bought together with one gallery's setup; the new gallery starts with it.
   *  STORAGE_EXTEND: the GB added to an event (0 or from 5); `months` is then the months added (0 to 12). */
  storageGb?: number
}

/** Every current price (₹). */
export interface Prices {
  main: number
  quick: number
  main2: number
  main4: number
  quick2: number
  quick4: number
  upgrade: number
  /** Unique guests after which a Quick event is offered the upgrade. */
  upgradeGuests: number
  /** Storage price per GB per month. */
  storageGb: number
  /** GB included with a Main event. */
  freeStorageGb: number
  /** GB included with a Quick event (absent from older servers: then the Main value). */
  freeStorageGbQuick?: number
  /** Setting up one client gallery. */
  clientSetup: number
  /** How long a gallery stays open. */
  activeMonths: number
  /** An extra event on a paid-up pack (past its monthly events). A Main pack's covers Quick events too. */
  main2Extra: number
  main4Extra: number
  quick2Extra: number
  quick4Extra: number
  /** A Main event for a studio on a paid-up Quick pack. */
  quickPackMain: number
  /** "Find my photos" (AI face search for guests) add-on, per event; older servers omit them. */
  faceSearchMain?: number
  faceSearchQuick?: number
  /** What "Find my photos" ADDS to each pack a month (₹); older servers omit them. */
  facePackMain2?: number
  facePackMain4?: number
  facePackQuick2?: number
  facePackQuick4?: number
}

/** The result of a guest's face search. */
export interface FindMeResult {
  photos: PublicPhoto[]
  count: number
  /** The code this phone keeps to show the photos again ("Remember me"); absent when nothing matched. */
  matchId?: string | null
}

/** A remembered match: its photos now, and whether photos were scanned since it was last checked. */
export interface MatchResult {
  photos: PublicPhoto[]
  count: number
  hasNew: boolean
}

/** One event's "Find my photos" add-on, for the dashboard. */
export interface FaceSearchStatus {
  enabled: boolean
  /** The server can run face search at all (a feature flag); false while it is not switched on. */
  available: boolean
  indexed: number
  total: number
  mainPrice: number
  quickPrice: number
  /** Bought for this event: the studio may switch it on and off itself. */
  paid?: boolean
  /** Not paid yet, but the studio's pack covers it now: it may switch it on without paying. */
  packCovered?: boolean
  /** Guests see only the photos they are in (selfie first). Needs face search on. */
  privateGallery?: boolean
  /** Why scanning and searching are paused (an AWS setup refusal); the exact reason for McreatiK, a plain note for studios. */
  problem?: string | null
  /** Find my photos with the studio's monthly plan: Pro and Studio include it (limit events a month, 0 = no limit). */
  plan?: { included: boolean; planActive: boolean; usedThisMonth: number; limit: number }
}

export interface EventPayment {
  id: string
  studioId: string
  studioName: string
  events: number
  unitPrice: number
  amount: number
  /** UPI transaction ID (UTR) the studio reported (UPI QR payments only). */
  utr: string | null
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  note: string | null
  createdAt: string
  reviewedAt: string | null
  /** Always a UPI QR payment, checked by McreatiK. */
  method: 'UPI_QR'
  item: PurchaseItem
  eventId: string | null
  eventName: string | null
  /** The pack a PLAN payment paid for. */
  plan: Plan | null
  /** The months bought (keeping a gallery open, or a client gallery's open months); 0 when not recorded. */
  months?: number
  /** What it bought is already added; false while a new studio's payment waits for McreatiK to confirm it. */
  applied?: boolean
}

/** The logged-in studio's plan and allowance. */
export interface BillingSummary {
  plan: Plan
  /** McreatiK itself or an unlimited studio: never asked to pay. */
  free: boolean
  monthlyQuota: number
  usedThisMonth: number
  /** Bought (or given) events left; carry over month to month. */
  credits: number
  /** What one more Main event costs this studio (the pack's extra price while a pack is paid up). */
  unitPrice: number
  /** What one more Quick event costs this studio. */
  quickUnitPrice: number
  monthlyPrice: number
  upiId: string | null
  payeeName: string | null
  payments: EventPayment[]
  mainCredits: number
  quickCredits: number
  /** Last month's unused pack events, still usable this month. */
  carryOver: number
  /** The pack is paid up (or within its few days' grace). */
  packActive: boolean
  planPaidUntil: string | null
  /** "Find my photos" on the pack is paid up (or within its grace days), and until when. */
  facePackActive?: boolean
  facePackPaidUntil?: string | null
  prices: Prices
  /** Client galleries paid for and not created yet. */
  clientCredits: number
  /** Free trial events left (a new studio's one small free event). */
  trialEvents?: number
}

export interface StudioBilling {
  studioId: string
  plan: Plan
  monthlyQuota: number
  usedThisMonth: number
  credits: number
  mainCredits: number
  quickCredits: number
  planPaidUntil: string | null
  packActive: boolean
  clientCredits: number
  /** GB McreatiK adds to this studio's storage plan. */
  extraStorageGb?: number
}

export interface BillingSettings {
  upiId: string | null
  payeeName: string | null
  /** The single Main event price. */
  perEventPrice: number
  /** The older Monthly plan: extra events and its monthly price. */
  extraEventPrice?: number
  monthlyPrice?: number
  quickPrice: number
  main2Price: number
  main4Price: number
  quick2Price: number
  quick4Price: number
  upgradePrice: number
  upgradeGuests: number
  storageGbPrice: number
  freeStorageGb: number
  freeStorageGbQuick?: number
  clientSetupPrice: number
  activeMonths: number
  main2ExtraPrice: number
  main4ExtraPrice: number
  quick2ExtraPrice: number
  quick4ExtraPrice: number
  quickPackMainPrice: number
  faceSearchMainPrice?: number
  faceSearchQuickPrice?: number
  /** What "Find my photos" adds to each pack a month (₹). */
  facePackMain2Price?: number
  facePackMain4Price?: number
  facePackQuick2Price?: number
  facePackQuick4Price?: number
}

/** One event's face-search usage, as AWS Rekognition bills it (McreatiK only). */
export interface FaceUsageEvent {
  eventId: string
  eventName: string | null
  studioName: string | null
  /** null once the event is deleted. */
  eventType: 'MAIN' | 'QUICK' | null
  eventDate: string | null
  /** Paid by the studio; false is a McreatiK free trial. */
  paid: boolean
  photosScanned: number
  facesIndexed: number
  searches: number
  /** Photos the local check found no face in: never sent to AWS, so not billed. */
  photosSkipped: number
  firstDay: string | null
  lastDay: string | null
}

export interface FaceUsageDay {
  day: string
  photosScanned: number
  facesIndexed: number
  searches: number
  photosSkipped: number
}

export interface FaceUsage {
  from: string
  to: string
  events: FaceUsageEvent[]
  days: FaceUsageDay[]
}

/** Current prices for the public /pricing page. */
export interface PublicPricing {
  perEventPrice: number
  monthlyPrice: number
  monthlyEvents: number
  extraEventPrice: number
  currency: 'INR'
  packages?: Prices
  faceSearchMainPrice?: number
  faceSearchQuickPrice?: number
  /** The monthly storage plans (older servers omit them). */
  plans?: StoragePlans
}
