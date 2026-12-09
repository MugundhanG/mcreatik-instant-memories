import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { adminApi, ApiError } from '../lib/api'
import { localIsoDate } from '../lib/format'
import type { BillingSummary, EventStatus, EventType, PlanStatus, Studio } from '../lib/types'
import { useSession } from './auth'
import { BuyEventsDialog } from './BuyEventsDialog'
import { eventCovered, includedGb, isPack, isStoragePlan, rupees, STORAGE_PLAN_NAME } from './plans'
import { StoragePlanDialog } from './StoragePlanDialog'
import { Button, Card, ErrorText, Field, inputClass } from './ui'

/** How this event will be paid for: the pack, a bought event, or a price to pay. */
function coverage(b: BillingSummary, type: EventType): string {
  if (b.free) return 'Included in your plan.'
  if ((b.trialEvents ?? 0) > 0 && type !== 'CLIENT') return 'Your free event: 5 GB of photos (about 400), open for 14 days from the event date. Find my photos comes with the Pro and Studio plans.'
  if (isStoragePlan(b.plan)) return b.packActive ? `Included: unlimited events on your ${STORAGE_PLAN_NAME[b.plan]} plan. Each event has a live gallery for guests and a gallery for the couple; use either or both. Only the storage the photos use counts.` : 'Your plan has ended: renew it to create events.'
  if (!isPack(b.plan) && (b.trialEvents ?? 0) <= 0 && b.mainCredits <= 0 && b.quickCredits <= 0 && b.clientCredits <= 0) return 'Choose a monthly plan to create events: unlimited events, from 200 GB of storage.'
  if (type === 'CLIENT') {
    return b.clientCredits > 0
      ? `Uses 1 of your ${b.clientCredits} paid client galler${b.clientCredits === 1 ? 'y' : 'ies'}. Then add storage for the photos.`
      : `You'll be asked to pay ${rupees(b.prices.clientSetup)} to set it up, then add storage at ${rupees(b.prices.storageGb)} per GB a month.`
  }
  const packCovers = b.packActive && (b.plan === 'MONTHLY' || b.plan.startsWith('MAIN') || (type === 'QUICK' && b.plan.startsWith('QUICK')))
  if (packCovers && b.carryOver > 0) return `Uses 1 of the ${b.carryOver} event${b.carryOver === 1 ? '' : 's'} carried over from last month.`
  if (packCovers && b.usedThisMonth < b.monthlyQuota) return `Included in your pack: ${b.monthlyQuota - b.usedThisMonth} of ${b.monthlyQuota} events left this month.`
  if (type === 'QUICK' && b.quickCredits > 0) return `Uses 1 of your ${b.quickCredits} bought Quick event${b.quickCredits === 1 ? '' : 's'}.`
  if (b.mainCredits > 0) return `Uses 1 of your ${b.mainCredits} bought Main event${b.mainCredits === 1 ? '' : 's'}.`
  const price = type === 'QUICK' ? b.quickUnitPrice : b.unitPrice
  const extra = price < (type === 'QUICK' ? b.prices.quick : b.prices.main) ? ' (extra event at your pack price)' : ''
  return `You'll be asked to pay ${rupees(price)} for this event${extra}.`
}

export default function NewEventPage() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [eventDate, setEventDate] = useState(() => localIsoDate())
  const [status, setStatus] = useState<EventStatus>('UPCOMING')
  const [slug, setSlug] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [eventType, setEventType] = useState<EventType>('MAIN')
  const [billing, setBilling] = useState<BillingSummary | null>(null)
  const [payment, setPayment] = useState<{ billing: BillingSummary; reason: string } | null>(null)
  // Studios not on a pack choose a monthly storage plan instead of paying per event.
  const [planChoice, setPlanChoice] = useState<{ billing: BillingSummary; status: PlanStatus; reason: string } | null>(null)
  // How long the galleries stay open. Main and Quick include `activeMonths`; more months are bought right after
  // creating the event. A client gallery's months are part of its purchase (default 1).
  const [monthsChoice, setMonthsChoice] = useState<number | null>(null)
  const [extend, setExtend] = useState<{ eventId: string; months: number } | null>(null)
  // The super admin can create the event for a client studio.
  const superAdmin = useSession()?.role === 'SUPER_ADMIN'
  const [studios, setStudios] = useState<Studio[]>([])
  const [ownerId, setOwnerId] = useState('')
  useEffect(() => {
    if (superAdmin) adminApi.studios().then((list) => setStudios(list.filter((s) => !s.disabled))).catch(() => {})
  }, [superAdmin])
  useEffect(() => {
    adminApi.billing().then(setBilling).catch(() => {})
  }, [])

  const included = billing?.prices.activeMonths ?? 3
  const client = eventType === 'CLIENT'
  const months = monthsChoice ?? (client ? 1 : included)
  // Per-event prices and paid extra months only apply to the older packs; a storage plan has no event prices.
  const legacy = !!billing && (isPack(billing.plan) || billing.plan === 'MONTHLY')
  const pays = !!billing && !billing.free && !ownerId && legacy
  const showMonths = pays && (client ? billing.clientCredits === 0 : true)
  const extraMonths = client ? 0 : Math.max(0, months - included)
  const extraPrice = billing ? extraMonths * includedGb(billing.prices, eventType) * billing.prices.storageGb : 0

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    await create()
  }

  const create = async () => {
    try {
      const event = await adminApi.createEvent({ name, eventDate, status, slug: slug.trim() || undefined, ownerId: ownerId || undefined, eventType })
      if (pays && extraMonths > 0) {
        // The studio chose more than the included months: the usual "Keep more months" purchase, prefilled.
        setExtend({ eventId: event.id, months: extraMonths })
        setBusy(false)
        return
      }
      navigate(`/admin/events/${event.id}`, { replace: true })
    } catch (err) {
      // Out of events for this month (or a per-event plan): offer to buy, then create it straight after.
      if (err instanceof ApiError && ['EVENT_PAYMENT_REQUIRED', 'CLIENT_PAYMENT_REQUIRED', 'PLAN_ENDED'].includes(err.code) && !ownerId) {
        try {
          const b = await adminApi.billing()
          if (!isPack(b.plan) && b.plan !== 'MONTHLY') {
            setPlanChoice({ billing: b, status: await adminApi.planStatus(), reason: err.message })
            setBusy(false)
            return
          }
          setPayment({ billing: b, reason: err.message })
        } catch {
          setError(err.message)
        }
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not create the event')
      }
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {payment && (
        <BuyEventsDialog
          billing={payment.billing}
          purchase={{ item: eventType === 'CLIENT' ? 'CLIENT_SETUP' : eventType === 'QUICK' ? 'QUICK_EVENT' : 'MAIN_EVENT', quantity: 1, ...(client ? { months } : {}) }}
          reason={payment.reason}
          onClose={() => setPayment(null)}
          onPaid={() => {
            setPayment(null)
            setBusy(true)
            void create()
          }}
        />
      )}
      {planChoice && (
        <StoragePlanDialog billing={planChoice.billing} status={planChoice.status} reason={planChoice.reason}
          onClose={() => setPlanChoice(null)}
          onPaid={() => {
            setPlanChoice(null)
            setBusy(true)
            void create()
          }} />
      )}
      {extend && billing && (
        <BuyEventsDialog
          billing={billing}
          purchase={{ item: 'STORAGE_EXTEND', eventId: extend.eventId, storageGb: 0, months: extend.months }}
          storage={{ quota: includedGb(billing.prices, eventType), usedGb: 1, monthsLeft: included }}
          reason={`Your event is created. It includes ${included} months; you chose ${extend.months + included}. Pay for the extra ${extend.months} month${extend.months === 1 ? '' : 's'}, or close this to keep ${included}.`}
          onClose={() => navigate(`/admin/events/${extend.eventId}`, { replace: true })}
          onPaid={() => navigate(`/admin/events/${extend.eventId}`, { replace: true })}
        />
      )}
      <Link to="/admin" className="text-sm text-muted hover:text-ink">← Events</Link>
      <Card title="New event">
        <form onSubmit={submit} className="space-y-5">
          {superAdmin && studios.length > 1 && (
            <Field label="Studio" hint="Whose event this is: they see it in their own dashboard">
              <select className={inputClass} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                {studios.map((s) => (
                  <option key={s.id} value={s.role === 'SUPER_ADMIN' ? '' : s.id}>{s.role === 'SUPER_ADMIN' ? `${s.name} (my own event)` : s.name}</option>
                ))}
              </select>
            </Field>
          )}
          {legacy ? (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Event type</legend>
            <div role="radiogroup" aria-label="Event type" className="grid gap-2 sm:grid-cols-3">
              {([
                ['MAIN', 'Main event', 'Weddings, receptions, big birthdays, big functions and corporate events.', billing?.unitPrice],
                ['QUICK', 'Quick event', `Engagements, small birthdays, baby showers: up to about ${billing?.prices.upgradeGuests ?? 200} guests. Upgrade to Main later if it grows.`, billing?.quickUnitPrice],
                ['CLIENT', 'Client gallery only', 'No live event: a private gallery for the couple to pick album photos and download. You add the photos and storage.', billing?.prices.clientSetup],
              ] as const).map(([type, title, body, price]) => (
                <button key={type} type="button" role="radio" aria-checked={eventType === type} onClick={() => { setEventType(type); setMonthsChoice(null) }}
                  className={`rounded-xl border p-3 text-left transition-colors ${eventType === type ? 'border-ink bg-stone-50 ring-1 ring-ink' : 'border-line hover:border-stone-400'}`}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{title}</span>
                    {price !== undefined && billing && !billing.free && legacy && (
                      <span className="text-sm tabular-nums text-muted" data-testid={`price-${type}`}>
                        {eventCovered(billing, type) ? (type === 'CLIENT' ? 'Paid · + storage' : 'Included') : `${rupees(price)}${type === 'CLIENT' ? ' + storage' : ''}`}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-xs text-muted">{body}</span>
                </button>
              ))}
            </div>
            {billing && !ownerId && <p className="mt-2 text-xs text-muted" data-testid="coverage">{coverage(billing, eventType)}</p>}
          </fieldset>
          ) : (
            // Monthly plans: no event types. Every event has the guests' live gallery and the couple's gallery; the
            // studio uses either or both, and can switch either off in Settings → Gallery access.
            billing && !ownerId && <p className="rounded-lg bg-stone-50 px-3 py-2 text-sm text-muted" data-testid="coverage">{coverage(billing, eventType)}</p>
          )}
          <Field label="Event name" hint="Shown to guests, e.g. “Arun & Priya Wedding”">
            <input className={inputClass} required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Date">
              <input className={inputClass} type="date" required value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
            </Field>
            <Field label="Status">
              <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as EventStatus)}>
                <option value="DRAFT">Draft (gallery hidden)</option>
                <option value="UPCOMING">Upcoming</option>
                <option value="LIVE">Live</option>
              </select>
            </Field>
          </div>
          {showMonths && (
            <Field label="Gallery open for" hint={client
              ? 'The months are part of the client gallery purchase: setup + storage × months.'
              : `${included} months are included. Each extra month is ${rupees(includedGb(billing.prices, eventType) * billing.prices.storageGb)} (${includedGb(billing.prices, eventType)} GB × ${rupees(billing.prices.storageGb)}).`}>
              <select className={inputClass} value={months} onChange={(e) => setMonthsChoice(Number(e.target.value))} aria-label="Gallery open for">
                {Array.from({ length: 12 - (client ? 0 : included - 1) }, (_, i) => i + (client ? 1 : included)).map((m) => (
                  <option key={m} value={m}>{m} month{m === 1 ? '' : 's'}{!client && m === included ? ' (included)' : ''}</option>
                ))}
              </select>
              {extraMonths > 0 && <span className="mt-1 block text-xs text-muted" data-testid="extra-months">Extra {extraMonths} month{extraMonths === 1 ? '' : 's'}: {rupees(extraPrice)}, paid right after the event is created.</span>}
            </Field>
          )}
          <Field label="Gallery address (optional)" hint="Leave empty for a hard-to-guess address like arun-priya-7k3dqx9mzp. A custom address is easier for strangers to guess.">
            <input className={inputClass} value={slug} placeholder="auto" onChange={(e) => setSlug(e.target.value.toLowerCase())} />
          </Field>
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="check-note">
            <b>Check the event name and date before you create it.</b> They are printed on your QR cards and shown to guests, and can't be changed afterwards.
          </p>
          <ErrorText>{error}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button onClick={() => navigate('/admin')}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Creating…' : 'Create event'}</Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
