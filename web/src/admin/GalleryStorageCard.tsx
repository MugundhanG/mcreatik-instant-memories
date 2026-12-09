import { useState } from 'react'
import { adminApi, ApiError } from '../lib/api'
import type { BillingSummary, EventDetail, Purchase } from '../lib/types'
import { BuyEventsDialog } from './BuyEventsDialog'
import { formatGb, isStoragePlan, monthsLeft, photosPerGb, rupees, STORAGE_PLAN_NAME } from './plans'
import { Button, Card, ErrorText, inputClass } from './ui'

const GB = 1024 ** 3
const DELETE_AFTER_DAYS = 30
/** Days after a live event to add storage before the couple's gallery is paused. */
export const STORAGE_GRACE_DAYS = 14

function day(iso: string, plusDays = 0) {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + plusDays)
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
}

/**
 * Storage and the active period of one event: how much it uses of what it has, how long it stays open, and the
 * one button to add storage, months, or both. McreatiK's own and unlimited studios have no limits here.
 */
export function GalleryStorageCard({ event, billing, bytes, onChanged }: {
  event: EventDetail
  billing: BillingSummary | null
  /** What the event stores now (live from the stats). */
  bytes: number
  onChanged: () => void
}) {
  const [buying, setBuying] = useState<Purchase | null>(null)
  if (!billing) return null
  if (isStoragePlan(billing.plan)) return <PlanEventStorage event={event} billing={billing} bytes={bytes} onChanged={onChanged} />
  if (event.freeTrial) return <TrialEventStorage event={event} bytes={bytes} />
  const client = event.eventType === 'CLIENT'
  const quota = event.storageQuotaGb ?? 0
  const quotaBytes = quota * GB
  const over = Math.max(0, bytes - quotaBytes)
  const neededGb = Math.max(1, Math.ceil(over / GB))
  const percent = quotaBytes > 0 ? Math.min(100, Math.round((bytes / quotaBytes) * 100)) : bytes > 0 ? 100 : 0
  const free = billing.free
  const { storageGb, activeMonths } = billing.prices
  // Storage bought now is charged for the months the gallery has left.
  const months = monthsLeft(event.activeUntil, activeMonths)

  return (
    <Card title="Gallery & storage">
      {buying && (
        <BuyEventsDialog billing={billing} purchase={buying}
          storage={{ quota, usedGb: Math.max(1, Math.ceil(bytes / GB)), monthsLeft: months }} onClose={() => setBuying(null)} onPaid={() => {
          setBuying(null)
          onChanged()
        }} />
      )}
      <div className="space-y-4 text-sm" data-testid="storage-card">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <p><b className="tabular-nums">{formatGb(bytes)}</b> <span className="text-muted">used{!free && <> of {quota} GB</>}</span></p>
            {!free && quota > 0 && <p className="text-xs text-muted">≈ {photosPerGb(Math.max(0, (quotaBytes - bytes) / GB)).toLocaleString('en-IN')} more photos fit</p>}
          </div>
          {!free && (
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label="Storage used" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full ${over > 0 ? 'bg-red-500' : percent > 85 ? 'bg-amber-500' : 'bg-[#b37a2c]'}`} style={{ width: `${percent}%` }} />
            </div>
          )}
        </div>

        {!free && client && quota === 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900" role="status">Add storage to start uploading photos to this client gallery.</p>
        )}
        {!free && !client && over > 0 && (
          <p data-testid="storage-over" role="status" className={`rounded-lg px-3 py-2 ${event.storageLocked ? 'bg-red-50 text-red-900' : 'bg-amber-50 text-amber-900'}`}>
            {event.storageLocked
              ? <><b>The couple's gallery is paused</b> until storage is added: this event uses {formatGb(over)} more than its {quota} GB. The guests' gallery and every photo are untouched.</>
              : <>This event uses {formatGb(over)} more than the {quota} GB included. Add {Math.max(5, neededGb)} GB ({rupees(Math.max(5, neededGb) * storageGb * months)}) by <b>{day(event.eventDate, STORAGE_GRACE_DAYS)}</b> to keep the couple's gallery open. Uploads are never stopped.</>}
          </p>
        )}

        {event.activeUntil ? (
          <p data-testid="active-until" className={event.expired ? 'font-medium text-red-700' : ''}>
            {event.expired
              ? <>Closed on {day(event.activeUntil)}: guests and the couple see "expired". Deleted for good on {day(event.activeUntil, DELETE_AFTER_DAYS)}.</>
              : <>Open until <b>{day(event.activeUntil)}</b>, then deleted on {day(event.activeUntil, DELETE_AFTER_DAYS)} unless kept longer.</>}
          </p>
        ) : <p className="text-muted">Kept with no end date.</p>}

        {!free && (
          <div className="flex flex-wrap gap-2">
            <Button variant={over > 0 || event.expired || (client && quota === 0) ? 'primary' : 'secondary'}
              onClick={() => setBuying({
                item: 'STORAGE_EXTEND', eventId: event.id,
                storageGb: over > 0 ? Math.max(5, neededGb) : client && quota === 0 ? 25 : event.expired ? 0 : 10,
                months: event.expired ? activeMonths : 0,
              })}>
              Change storage &amp; months
            </Button>
          </div>
        )}
        {!free && <p className="text-xs text-muted">Storage is {rupees(storageGb)} per GB a month ({rupees(storageGb * months)} per GB for the {months} month{months === 1 ? '' : 's'} this gallery has left), about {photosPerGb(1)} full-quality photos per GB. Main events include {billing.prices.freeStorageGb} GB and Quick events {billing.prices.freeStorageGbQuick ?? billing.prices.freeStorageGb} GB for {activeMonths} months; storage is added from 5 GB.</p>}
      </div>
    </Card>
  )
}

/**
 * An event on a monthly storage plan: no own limit or closing date, its photos count toward the plan's storage, and
 * the studio can delete a finished event's photos to free space (typing the event name to confirm).
 */
function PlanEventStorage({ event, billing, bytes, onChanged }: { event: EventDetail; billing: BillingSummary; bytes: number; onChanged: () => void }) {
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const plan = isStoragePlan(billing.plan) ? STORAGE_PLAN_NAME[billing.plan] : ''
  const live = event.status === 'LIVE'
  const gone = bytes === 0 && event.status === 'ARCHIVED'

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await adminApi.deleteEventPhotos(event.id, typed)
      setAsking(false)
      onChanged()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not delete the photos')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Gallery & storage">
      <div className="space-y-4 text-sm" data-testid="storage-card">
        <p><b className="tabular-nums">{formatGb(bytes)}</b> <span className="text-muted">used, counted in your {plan} plan's storage</span></p>
        <p className="text-muted">{gone ? 'This event’s photos were deleted. The event stays in your list as a record.' : billing.packActive
          ? 'Open for guests and the couple as long as you keep your plan.'
          : 'Your plan has ended: renew it from the Events page to keep this gallery.'}</p>
        {!gone && bytes > 0 && (asking ? (
          <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-3" data-testid="delete-photos-confirm">
            <p className="text-red-900"><b>Delete every photo of this event for good?</b> Guests and the couple will see that the gallery has closed. Download what you need first. This cannot be undone.</p>
            <label className="block">
              <span className="text-xs text-red-900">Type the event name to confirm: <b>{event.name}</b></span>
              <input className={`${inputClass} mt-1`} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Event name to confirm" />
            </label>
            <ErrorText>{error}</ErrorText>
            <div className="flex justify-end gap-2">
              <Button onClick={() => { setAsking(false); setTyped(''); setError(null) }} disabled={busy}>Cancel</Button>
              <Button variant="danger" onClick={() => void remove()} disabled={busy || typed.trim() !== event.name.trim()}>
                {busy ? 'Deleting…' : `Delete ${formatGb(bytes)} of photos`}
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button variant="secondary" disabled={live} onClick={() => setAsking(true)}>Delete photos to free storage</Button>
            {live && <p className="mt-1 text-xs text-muted">Not while the event is live. Mark it completed first.</p>}
          </div>
        ))}
      </div>
    </Card>
  )
}

/** A new studio's free event: what it holds of its 5 GB, when it closes, and the way to keep going (a plan). */
function TrialEventStorage({ event, bytes }: { event: EventDetail; bytes: number }) {
  const quota = (event.storageQuotaGb ?? 5) * GB
  const percent = Math.min(100, Math.round((bytes / quota) * 100))
  return (
    <Card title="Gallery & storage">
      <div className="space-y-3 text-sm" data-testid="storage-card">
        <p><b className="tabular-nums">{formatGb(bytes)}</b> <span className="text-muted">of your free event's {event.storageQuotaGb ?? 5} GB</span></p>
        <div className="h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label="Storage used" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full rounded-full ${percent >= 100 ? 'bg-red-500' : percent > 85 ? 'bg-amber-500' : 'bg-[#b37a2c]'}`} style={{ width: `${percent}%` }} />
        </div>
        {event.activeUntil && <p data-testid="active-until">Open until <b>{day(event.activeUntil)}</b>, then deleted on {day(event.activeUntil, DELETE_AFTER_DAYS)}.</p>}
        <p className="rounded-lg bg-[#fbf6ef] px-3 py-2" data-testid="trial-note">
          <b>Free event.</b> Choose a monthly plan on the Events page to keep this gallery open, add more photos and add Find my photos. Nothing is lost when you do.
        </p>
      </div>
    </Card>
  )
}
