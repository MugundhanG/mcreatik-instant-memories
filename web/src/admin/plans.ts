import type { BillingSummary, EventType, Plan, Prices, Purchase, PurchaseItem, StoragePlan, StoragePlans } from '../lib/types'

export const PLAN_LABEL: Record<Plan, string> = {
  PER_EVENT: 'Per event',
  MAIN_2: 'Main pack · 2 events/month',
  MAIN_4: 'Main pack · 4 events/month',
  QUICK_2: 'Quick pack · 2 events/month',
  QUICK_4: 'Quick pack · 4 events/month',
  MONTHLY: 'Monthly package (older)',
  UNLIMITED: 'Unlimited',
  STARTER: 'Starter · 200 GB',
  PRO: 'Pro · 500 GB',
  STUDIO: 'Studio · 1 TB',
}

/** The monthly storage plans sold now, smallest first. */
export const STORAGE_PLANS: StoragePlan[] = ['STARTER', 'PRO', 'STUDIO']

export const STORAGE_PLAN_NAME: Record<StoragePlan, string> = { STARTER: 'Starter', PRO: 'Pro', STUDIO: 'Studio' }

export const isStoragePlan = (p: Plan): p is StoragePlan => (STORAGE_PLANS as Plan[]).includes(p)

/** Shown until the server sends its own (older servers). */
export const STORAGE_PLANS_DEFAULT: StoragePlans = { starterPrice: 999, proPrice: 1999, studioPrice: 3499, starterGb: 200, proGb: 500, studioGb: 1000 }

export function storagePlanPrice(plan: StoragePlan, plans: StoragePlans): number {
  return plan === 'STARTER' ? plans.starterPrice : plan === 'PRO' ? plans.proPrice : plans.studioPrice
}

export function storagePlanGb(plan: StoragePlan, plans: StoragePlans): number {
  return plan === 'STARTER' ? plans.starterGb : plan === 'PRO' ? plans.proGb : plans.studioGb
}

/** Find my photos with a plan: "Not included", "Included", or "3 events a month". */
export function planFaceLabel(plan: StoragePlan, plans: StoragePlans): string {
  if (plan === 'STARTER') return 'Not included'
  const n = plan === 'PRO' ? plans.proFaceEvents ?? 3 : plans.studioFaceEvents ?? 8
  return n === 0 ? 'Included, any event' : `Included on ${n} events a month`
}

/** "200 GB", "1 TB". */
export const sizeLabel = (gb: number) => (gb >= 1000 && gb % 1000 === 0 ? `${gb / 1000} TB` : `${gb.toLocaleString('en-IN')} GB`)

/** What `months` months cost before any credit: a full year is charged as 10 months. */
export const storagePlanAmount = (plan: StoragePlan, plans: StoragePlans, months: number) =>
  storagePlanPrice(plan, plans) * (months === 12 ? 10 : months)

export const PACKS: Plan[] = ['MAIN_2', 'MAIN_4', 'QUICK_2', 'QUICK_4']

/** Events a pack gives each month. */
export const PACK_EVENTS: Partial<Record<Plan, number>> = { MAIN_2: 2, MAIN_4: 4, QUICK_2: 2, QUICK_4: 4 }

/** "Main 4 pack": a pack's short name. */
export const packShortName = (p: Plan) => `${p.startsWith('QUICK') ? 'Quick' : 'Main'} ${PACK_EVENTS[p] ?? ''} pack`.replace('  ', ' ')

export const isPack = (p: Plan) => PACKS.includes(p)

/** Shown until the server sends the add-on's prices (older servers). */
export const FACE_SEARCH_MAIN_DEFAULT = 499
export const FACE_SEARCH_QUICK_DEFAULT = 299

/** GB included with a new event of this type (a Quick event has its own, smaller allowance; older servers send one). */
export function includedGb(prices: Pick<Prices, 'freeStorageGb' | 'freeStorageGbQuick'>, type: EventType): number {
  return type === 'QUICK' ? prices.freeStorageGbQuick ?? prices.freeStorageGb : prices.freeStorageGb
}

export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`

/** A pack's monthly price. */
export function packPrice(plan: Plan, prices: Prices): number {
  switch (plan) {
    case 'MAIN_2': return prices.main2
    case 'MAIN_4': return prices.main4
    case 'QUICK_2': return prices.quick2
    case 'QUICK_4': return prices.quick4
    default: return 0
  }
}

/** What "Find my photos" adds to a pack a month (older servers: 500 for a 2-event pack, 1,000 for a 4-event pack). */
export function facePackAddOn(plan: Plan, prices: Prices): number {
  switch (plan) {
    case 'MAIN_2': return prices.facePackMain2 ?? 500
    case 'MAIN_4': return prices.facePackMain4 ?? 1000
    case 'QUICK_2': return prices.facePackQuick2 ?? 500
    case 'QUICK_4': return prices.facePackQuick4 ?? 1000
    default: return 0
  }
}

/** What studios pay in total a month: the pack plus Find my photos. */
export const packWithFacePrice = (plan: Plan, prices: Prices) => packPrice(plan, prices) + facePackAddOn(plan, prices)

/** What one unit of a purchase costs, the same way the server prices it. */
export function unitPrice(item: PurchaseItem, billing: BillingSummary, plan?: Plan, months?: number): number {
  switch (item) {
    case 'MAIN_EVENT': return billing.unitPrice
    case 'QUICK_EVENT': return billing.quickUnitPrice
    case 'UPGRADE': return billing.prices.upgrade
    case 'PLAN': return packPrice(plan ?? billing.plan, billing.prices)
    case 'STORAGE': return billing.prices.storageGb * (months ?? billing.prices.activeMonths)
    case 'EXTEND': return billing.prices.storageGb * (months ?? billing.prices.activeMonths)
    case 'STORAGE_EXTEND': return billing.prices.storageGb
    case 'CLIENT_SETUP': return billing.prices.clientSetup
    case 'FACE_SEARCH': return billing.prices.faceSearchMain ?? FACE_SEARCH_MAIN_DEFAULT
    case 'FACE_PACK': return facePackAddOn(billing.plan, billing.prices)
  }
}

/**
 * Months storage bought today is charged for: what is left of the gallery's open period, whole months rounded up,
 * at least 1 (no end date: the full period). The same rule as the server.
 */
export function monthsLeft(activeUntil: string | null | undefined, activeMonths: number, now = new Date()): number {
  if (!activeUntil) return Math.max(1, activeMonths)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const until = new Date(`${activeUntil}T00:00:00`)
  if (until <= today) return 1
  let months = (until.getFullYear() - today.getFullYear()) * 12 + until.getMonth() - today.getMonth()
  const plus = (m: number) => new Date(today.getFullYear(), today.getMonth() + m, today.getDate())
  if (plus(months) > until) months -= 1
  return plus(months) < until ? months + 1 : Math.max(1, months)
}

/** What the event has now, for pricing a combined storage + months purchase. */
export interface StorageContext {
  /** The event's storage quota (GB). */
  quota: number
  /** What it stores now, in whole GB (at least 1). */
  usedGb: number
  /** Months the gallery has left (what added storage is charged for). */
  monthsLeft: number
}

/**
 * Adding `gb` GB and `months` months in one payment, the way the server prices it: the GB added for the months left,
 * plus all the storage the gallery will then hold for the months added. The included 5 GB x 3 months is never charged.
 */
export function storageExtendPrice(prices: Prices, ctx: StorageContext, gb: number, months: number) {
  const storage = gb * prices.storageGb * ctx.monthsLeft
  const after = Math.max(ctx.quota + gb, ctx.usedGb)
  const time = after * prices.storageGb * months
  return { storage, time, after, total: storage + time }
}

/** About how many full-quality photos fit in this many GB (~12 MB each, with web versions). */
export const photosPerGb = (gb: number) => Math.round((gb * 1024) / 12.5 / 10) * 10

export const formatGb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(bytes < 10 * 1024 ** 3 ? 1 : 0)} GB`

/** "2 Main events", "Upgrade to Main", "1 month of Main pack · 4 events/month". */
export function describe(p: Purchase, billing: BillingSummary): string {
  const n = p.quantity ?? 1
  switch (p.item) {
    case 'MAIN_EVENT': return `${n} Main event${n === 1 ? '' : 's'}`
    case 'QUICK_EVENT': return `${n} Quick event${n === 1 ? '' : 's'}`
    case 'UPGRADE': return 'Upgrade to a Main event'
    case 'FACE_SEARCH': return 'Find my photos (face search)'
    case 'FACE_PACK': return `Find my photos · ${packShortName(p.plan ?? billing.plan)} · ${n} month${n === 1 ? '' : 's'}`
    case 'PLAN': return `${n} month${n === 1 ? '' : 's'} of ${PLAN_LABEL[p.plan ?? billing.plan]}`
    case 'STORAGE': { const m = p.months ?? billing.prices.activeMonths; return `${n} GB of storage for ${m} month${m === 1 ? '' : 's'}` }
    case 'STORAGE_EXTEND': {
      const parts = [p.storageGb ? `${p.storageGb} GB more storage` : '', p.months ? `${p.months} more month${p.months === 1 ? '' : 's'}` : '']
      return parts.filter(Boolean).join(' + ') || 'Storage and months'
    }
    case 'CLIENT_SETUP': return `${n} client galler${n === 1 ? 'y' : 'ies'}${p.storageGb ? ` + ${p.storageGb} GB for ${p.months ?? 1} month${(p.months ?? 1) === 1 ? '' : 's'}` : ''}`
    case 'EXTEND': { const m = p.months ?? billing.prices.activeMonths; return `${m} more month${m === 1 ? '' : 's'} (${n} GB)` }
  }
}

/** Whether creating an event of this type costs nothing more: free plan, this month's pack, carried-over or bought events. */
export function eventCovered(b: BillingSummary, type: EventType): boolean {
  if (b.free) return true
  if (type === 'CLIENT') return b.clientCredits > 0
  const packCovers = b.packActive && (b.plan === 'MONTHLY' || b.plan.startsWith('MAIN') || (type === 'QUICK' && b.plan.startsWith('QUICK')))
  if (packCovers && (b.carryOver > 0 || b.usedThisMonth < b.monthlyQuota)) return true
  return (type === 'QUICK' && b.quickCredits > 0) || b.mainCredits > 0
}

/** upi://pay link: any UPI app (GPay, PhonePe, Paytm…) opens it with payee and amount filled in. */
export function upiLink(upiId: string, payee: string | null, amount: number, note: string) {
  const q = new URLSearchParams({ pa: upiId, pn: payee || 'McreatiK', am: String(amount), cu: 'INR', tn: `McreatiK ${note}`.slice(0, 80) })
  return `upi://pay?${q}`
}
