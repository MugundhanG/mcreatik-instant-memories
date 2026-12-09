import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { adminApi, ApiError } from '../lib/api'
import { timeAgo } from '../lib/format'
import type { BillingSettings, EventPayment, Plan, StoragePlans, StudioBilling } from '../lib/types'
import { FACE_SEARCH_MAIN_DEFAULT, FACE_SEARCH_QUICK_DEFAULT, isPack, isStoragePlan, PACK_EVENTS, PACKS, packShortName, PLAN_LABEL, STORAGE_PLANS } from './plans'
import { Button, Card, ErrorText, Field, inputClass } from './ui'
import { useConfirm } from './useConfirm'

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`

/** What a payment bought, in a few words. */
function paymentFor(p: EventPayment): string {
  const n = p.events
  switch (p.item) {
    case 'QUICK_EVENT': return `${n} Quick event${n === 1 ? '' : 's'}`
    case 'UPGRADE': return `Upgrade to Main${p.eventName ? `: ${p.eventName}` : ''}`
    case 'PLAN': return `${p.months || n} month${(p.months || n) === 1 ? '' : 's'} · ${p.plan ? PLAN_LABEL[p.plan] : 'pack'}`
    case 'STORAGE': return `${n} GB storage${p.eventName ? `: ${p.eventName}` : ''}`
    case 'CLIENT_SETUP': return `${n} client galler${n === 1 ? 'y' : 'ies'}`
    case 'STORAGE_EXTEND': return `${n} GB${p.months ? ` + ${p.months} month${p.months === 1 ? '' : 's'}` : ''}${p.eventName ? `: ${p.eventName}` : ''}`
    case 'FACE_SEARCH': return `Find my photos${p.eventName ? `: ${p.eventName}` : ''}`
    case 'FACE_PACK': return `Find my photos · ${p.plan ? packShortName(p.plan) : 'pack'} · ${n} month${n === 1 ? '' : 's'}`
    case 'EXTEND': return `More months (${n} GB)${p.eventName ? `: ${p.eventName}` : ''}`
    default: return `${n} Main event${n === 1 ? '' : 's'}`
  }
}

/**
 * UPI payments studios reported, waiting for McreatiK to match them with the bank statement. The events were
 * usable straight away; rejecting takes them back.
 */
export function PaymentsToCheck({ onChange }: { onChange: () => void }) {
  const [payments, setPayments] = useState<EventPayment[]>([])
  const [confirm, confirmDialog] = useConfirm()
  const load = useCallback(() => adminApi.payments('PENDING').then(setPayments).catch(() => {}), [])
  useEffect(() => {
    load()
  }, [load])

  const approve = async (p: EventPayment) => {
    await adminApi.approvePayment(p.id)
    load()
    onChange()
  }
  const reject = async (p: EventPayment) => {
    const ok = await confirm({
      title: `Reject ${rupees(p.amount)} from ${p.studioName}?`,
      body: `Only if transaction ${p.utr} is not in your bank statement. What they bought (${paymentFor(p)}) is taken back.`,
      confirmLabel: 'Reject payment',
      danger: true,
    })
    if (!ok) return
    await adminApi.rejectPayment(p.id, 'Payment not received')
    load()
    onChange()
  }

  if (payments.length === 0) return null
  return (
    <Card title={`Payments to check (${payments.length})`} className="border-amber-200">
      {confirmDialog}
      <p className="mb-3 text-sm text-muted">Find each transaction ID (UTR) and amount in your bank or UPI app, then approve it.</p>
      <ul className="divide-y divide-line" data-testid="payments-to-check">
        {payments.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
            <div className="min-w-48 flex-1">
              <p className="font-medium">{p.studioName} · <span className="tabular-nums">{rupees(p.amount)}</span>
                {p.applied === false && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800" data-testid="payment-held">New studio · waiting, nothing added yet</span>}
              </p>
              <p className="text-xs text-muted">{paymentFor(p)} · {p.events} × {rupees(p.unitPrice)} · {timeAgo(p.createdAt)}</p>
            </div>
            <p className="font-mono text-sm" title="UPI transaction ID">UTR {p.utr}</p>
            <div className="flex gap-2">
              <Button variant="primary" onClick={() => approve(p)}>Received</Button>
              <Button variant="danger" onClick={() => reject(p)}>Not received</Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** The three monthly storage plans: their price a month and storage. Studios see the change at once. */
export function StoragePlansCard() {
  const [p, setP] = useState<StoragePlans | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    adminApi.storagePlans().then(setP).catch(() => {})
  }, [])
  if (!p) return null
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      setP(await adminApi.updateStoragePlans(p))
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save')
    }
  }
  const num = (k: keyof StoragePlans) => (e: React.ChangeEvent<HTMLInputElement>) => setP({ ...p, [k]: Number(e.target.value) || 0 })
  const rows = [['Starter', 'starterPrice', 'starterGb'], ['Pro', 'proPrice', 'proGb'], ['Studio', 'studioPrice', 'studioGb']] as const
  return (
    <Card title="Monthly plans">
      <form onSubmit={save} className="space-y-3" data-testid="storage-plans-settings">
        <p className="text-sm text-muted">Unlimited events; studios pay for storage. A year is charged as 10 months.</p>
        {rows.map(([name, price, gb]) => (
          <div key={name} className="grid grid-cols-[5rem_1fr_1fr] items-end gap-3">
            <span className="pb-2 text-sm font-medium">{name}</span>
            <Field label="₹ a month"><input className={inputClass} inputMode="numeric" aria-label={`${name} price`} value={p[price]} onChange={num(price)} /></Field>
            <Field label="Storage (GB)"><input className={inputClass} inputMode="numeric" aria-label={`${name} storage`} value={p[gb]} onChange={num(gb)} /></Field>
          </div>
        ))}
        <ErrorText>{error}</ErrorText>
        <div className="flex items-center justify-end gap-3">
          {saved && <span role="status" className="text-sm text-emerald-700">Saved ✓</span>}
          <Button type="submit" variant="primary">Save plans</Button>
        </div>
      </form>
    </Card>
  )
}

/** Where studios pay (UPI) and the prices. */
export function BillingSettingsCard() {
  const [s, setS] = useState<BillingSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    adminApi.billingSettings().then(setS).catch(() => {})
  }, [])
  if (!s) return null

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      setS(await adminApi.updateBillingSettings(s))
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save')
    }
  }
  const num = (k: keyof BillingSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) || 0 })

  return (
    <Card title="Payments & prices">
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Your UPI ID" hint="Studios pay here (QR and UPI app button)">
          <input className={inputClass} value={s.upiId ?? ''} onChange={(e) => setS({ ...s, upiId: e.target.value })} placeholder="mcreatik@okicici" />
        </Field>
        <Field label="Name shown in the UPI app">
          <input className={inputClass} value={s.payeeName ?? ''} onChange={(e) => setS({ ...s, payeeName: e.target.value })} placeholder="McreatiK Studios" />
        </Field>
        <Field label="Main event: single price (₹)">
          <input className={inputClass} inputMode="numeric" value={s.perEventPrice} onChange={num('perEventPrice')} />
        </Field>
        <Field label="Quick event: single price (₹)">
          <input className={inputClass} inputMode="numeric" value={s.quickPrice} onChange={num('quickPrice')} />
        </Field>
        <Field label="Main pack · 2 events (₹/month)">
          <input className={inputClass} inputMode="numeric" value={s.main2Price} onChange={num('main2Price')} />
        </Field>
        <Field label="Main pack · 4 events (₹/month)">
          <input className={inputClass} inputMode="numeric" value={s.main4Price} onChange={num('main4Price')} />
        </Field>
        <Field label="Quick pack · 2 events (₹/month)">
          <input className={inputClass} inputMode="numeric" value={s.quick2Price} onChange={num('quick2Price')} />
        </Field>
        <Field label="Quick pack · 4 events (₹/month)">
          <input className={inputClass} inputMode="numeric" value={s.quick4Price} onChange={num('quick4Price')} />
        </Field>
        <Field label="Main pack · 2 events: extra event (₹)" hint="Main or Quick, once the month's events are used">
          <input className={inputClass} inputMode="numeric" value={s.main2ExtraPrice} onChange={num('main2ExtraPrice')} />
        </Field>
        <Field label="Main pack · 4 events: extra event (₹)" hint="Main or Quick, once the month's events are used">
          <input className={inputClass} inputMode="numeric" value={s.main4ExtraPrice} onChange={num('main4ExtraPrice')} />
        </Field>
        <Field label="Quick pack · 2 events: extra Quick event (₹)">
          <input className={inputClass} inputMode="numeric" value={s.quick2ExtraPrice} onChange={num('quick2ExtraPrice')} />
        </Field>
        <Field label="Quick pack · 4 events: extra Quick event (₹)">
          <input className={inputClass} inputMode="numeric" value={s.quick4ExtraPrice} onChange={num('quick4ExtraPrice')} />
        </Field>
        <Field label="Main event for a Quick-pack studio (₹)" hint="While its Quick pack is paid up">
          <input className={inputClass} inputMode="numeric" value={s.quickPackMainPrice} onChange={num('quickPackMainPrice')} />
        </Field>
        <Field label="Find my photos: Main event (₹)" hint="Face-search add-on, per event">
          <input className={inputClass} inputMode="numeric" value={s.faceSearchMainPrice ?? FACE_SEARCH_MAIN_DEFAULT} onChange={num('faceSearchMainPrice')} />
        </Field>
        <Field label="Find my photos: Quick event (₹)" hint="Face-search add-on, per event">
          <input className={inputClass} inputMode="numeric" value={s.faceSearchQuickPrice ?? FACE_SEARCH_QUICK_DEFAULT} onChange={num('faceSearchQuickPrice')} />
        </Field>
        <Field label="Find my photos with Main 2 pack (₹ a month on top)" hint="Added to the pack's price while it is on">
          <input className={inputClass} inputMode="numeric" value={s.facePackMain2Price ?? 500} onChange={num('facePackMain2Price')} />
        </Field>
        <Field label="Find my photos with Main 4 pack (₹ a month on top)" hint="Added to the pack's price while it is on">
          <input className={inputClass} inputMode="numeric" value={s.facePackMain4Price ?? 1000} onChange={num('facePackMain4Price')} />
        </Field>
        <Field label="Find my photos with Quick 2 pack (₹ a month on top)" hint="Added to the pack's price while it is on">
          <input className={inputClass} inputMode="numeric" value={s.facePackQuick2Price ?? 500} onChange={num('facePackQuick2Price')} />
        </Field>
        <Field label="Find my photos with Quick 4 pack (₹ a month on top)" hint="Added to the pack's price while it is on">
          <input className={inputClass} inputMode="numeric" value={s.facePackQuick4Price ?? 1000} onChange={num('facePackQuick4Price')} />
        </Field>
        <Field label="Upgrade a Quick event to Main (₹)">
          <input className={inputClass} inputMode="numeric" value={s.upgradePrice} onChange={num('upgradePrice')} />
        </Field>
        <Field label="Offer the upgrade after (guests)" hint="Unique guests on a Quick event">
          <input className={inputClass} inputMode="numeric" value={s.upgradeGuests} onChange={num('upgradeGuests')} />
        </Field>
        <Field label="Storage (₹ per GB per month)">
          <input className={inputClass} inputMode="numeric" value={s.storageGbPrice} onChange={num('storageGbPrice')} />
        </Field>
        <Field label="Storage included with a Main event (GB)" hint="Free for the included months below">
          <input className={inputClass} inputMode="numeric" value={s.freeStorageGb} onChange={num('freeStorageGb')} />
        </Field>
        <Field label="Storage included with a Quick event (GB)" hint="Free for the included months below">
          <input className={inputClass} inputMode="numeric" value={s.freeStorageGbQuick ?? s.freeStorageGb} onChange={num('freeStorageGbQuick')} />
        </Field>
        <Field label="Client gallery setup (₹ each)">
          <input className={inputClass} inputMode="numeric" value={s.clientSetupPrice} onChange={num('clientSetupPrice')} />
        </Field>
        <Field label="Included months (and default length)" hint="Then the photos are deleted 30 days later unless kept longer">
          <input className={inputClass} inputMode="numeric" value={s.activeMonths} onChange={num('activeMonths')} />
        </Field>
        <div className="flex items-end justify-end gap-3">
          {saved && <span role="status" className="text-sm text-emerald-700">Saved ✓</span>}
          <Button type="submit" variant="primary">Save</Button>
        </div>
      </form>
      <div className="mt-2"><ErrorText>{error}</ErrorText></div>
    </Card>
  )
}

/** "Main events  − 3 +": the count a studio has to use, with one-click give / take back (never below 0). */
function CreditStepper({ label, value, busy, onStep }: { label: string; value: number; busy: boolean; onStep: (delta: 1 | -1) => void }) {
  const btn = 'flex size-7 items-center justify-center rounded-md border border-line bg-white text-base leading-none font-medium hover:bg-stone-100 disabled:opacity-40'
  return (
    <span className="inline-flex items-center gap-1.5" role="group" aria-label={label}>
      <span className="text-xs text-muted">{label}</span>
      <button type="button" className={btn} aria-label={`Take back one: ${label}`} disabled={busy || value <= 0} onClick={() => onStep(-1)}>−</button>
      <b className={`min-w-6 text-center tabular-nums ${value < 0 ? 'text-red-700' : ''}`} data-testid={`count-${label}`}>{value}</b>
      <button type="button" className={btn} aria-label={`Give one: ${label}`} disabled={busy} onClick={() => onStep(1)}>+</button>
    </span>
  )
}

/**
 * One studio's plan, this month's usage, pack paid-until date and the events it has to use. McreatiK changes the
 * package, the paid-until date and the Main / Quick / client counts with + / − (e.g. a free trial, or a refund), then
 * presses Save: nothing changes for the studio until then. Picking a package fills in its events per month.
 * Give it a key of the billing values, so it starts again from what the server has after a save.
 */
export function StudioPlan({ billing, onChange }: { billing: StudioBilling; onChange: () => void }) {
  const [plan, setPlan] = useState<Plan>(billing.plan)
  const [quota, setQuota] = useState(String(billing.monthlyQuota))
  const [paidUntil, setPaidUntil] = useState(billing.planPaidUntil ?? '')
  const [main, setMain] = useState(billing.mainCredits)
  const [quick, setQuick] = useState(billing.quickCredits)
  const [client, setClient] = useState(billing.clientCredits)
  const [extraGb, setExtraGb] = useState(String(billing.extraStorageGb ?? 0))
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const planChanged = plan !== billing.plan
  const quotaChanged = plan === 'MONTHLY' && Number(quota) !== billing.monthlyQuota && Number.isInteger(Number(quota))
  const dated = isPack(plan) || isStoragePlan(plan)
  const paidChanged = dated && paidUntil !== '' && paidUntil !== (billing.planPaidUntil ?? '')
  const extraChanged = isStoragePlan(plan) && Number.isInteger(Number(extraGb)) && Number(extraGb) >= 0 && Number(extraGb) !== (billing.extraStorageGb ?? 0)
  const dirty = planChanged || quotaChanged || paidChanged || extraChanged || main !== billing.mainCredits || quick !== billing.quickCredits || client !== billing.clientCredits

  // A newly chosen pack starts with its whole month; the current one shows what is left.
  const perMonth = PACK_EVENTS[plan] ?? 0
  const used = planChanged ? 0 : billing.usedThisMonth
  const packLeft = isPack(plan) && (planChanged || billing.packActive) ? Math.max(0, perMonth - used) : 0
  // Monthly storage plans are what studios buy now; the older packs stay listed for studios still on them.
  const plans: Plan[] = [...STORAGE_PLANS, 'UNLIMITED', 'PER_EVENT', ...PACKS, ...(billing.plan === 'MONTHLY' ? ['MONTHLY' as Plan] : [])]

  const edit = <T,>(set: (v: T) => void) => (v: T) => { setSaved(false); set(v) }
  const reset = () => {
    setPlan(billing.plan); setQuota(String(billing.monthlyQuota)); setPaidUntil(billing.planPaidUntil ?? '')
    setMain(billing.mainCredits); setQuick(billing.quickCredits); setClient(billing.clientCredits); setExtraGb(String(billing.extraStorageGb ?? 0)); setError(null)
  }
  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await adminApi.updateStudioBilling(billing.studioId, {
        ...(planChanged ? { plan } : {}),
        ...(quotaChanged ? { monthlyQuota: Number(quota) } : {}),
        ...(paidChanged ? { planPaidUntil: paidUntil } : {}),
        ...(extraChanged ? { extraStorageGb: Number(extraGb) } : {}),
        ...(main !== billing.mainCredits ? { addCredits: main - billing.mainCredits } : {}),
        ...(quick !== billing.quickCredits ? { addQuickCredits: quick - billing.quickCredits } : {}),
        ...(client !== billing.clientCredits ? { addClientCredits: client - billing.clientCredits } : {}),
      })
      setSaved(true)
      onChange()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-stone-50 px-3 py-2 text-sm" data-testid={`plan-${billing.studioId}`}>
      <select aria-label="Plan" value={plan} disabled={busy} onChange={(e) => edit(setPlan)(e.target.value as Plan)}
        className="h-8 rounded-md border border-line bg-white px-2 text-sm">
        {plans.map((p) => <option key={p} value={p}>{PLAN_LABEL[p]}</option>)}
      </select>
      {plan === 'MONTHLY' && (
        <>
          <span className="tabular-nums text-muted">{billing.usedThisMonth} of</span>
          <input aria-label="Events per month" inputMode="numeric" value={quota} onChange={(e) => edit(setQuota)(e.target.value)}
            className="h-8 w-14 rounded-md border border-line bg-white px-2 text-center text-sm tabular-nums" />
          <span className="text-muted">events this month</span>
        </>
      )}
      {isPack(plan) && (
        <>
          <span className="tabular-nums text-muted" data-testid={`pack-events-${billing.studioId}`}>
            <b className="text-ink">{perMonth} events a month</b> · {used} used · paid until
          </span>
          {planChanged && !paidUntil
            ? <span className="text-muted">a month from today</span>
            : <input type="date" aria-label="Paid until" value={paidUntil} onChange={(e) => edit(setPaidUntil)(e.target.value)}
                className={`h-8 rounded-md border bg-white px-2 text-sm ${planChanged || billing.packActive ? 'border-line' : 'border-red-300 text-red-700'}`} />}
          {!planChanged && !billing.packActive && <span className="text-xs font-medium text-red-700">ended</span>}
        </>
      )}
      {isStoragePlan(plan) && (
        <>
          <span className="text-muted">paid until</span>
          {planChanged && !paidUntil
            ? <span className="text-muted">a month from today</span>
            : <input type="date" aria-label="Paid until" value={paidUntil} onChange={(e) => edit(setPaidUntil)(e.target.value)}
                className={`h-8 rounded-md border bg-white px-2 text-sm ${planChanged || billing.packActive ? 'border-line' : 'border-red-300 text-red-700'}`} />}
          {!planChanged && !billing.packActive && <span className="text-xs font-medium text-red-700">ended</span>}
          <span className="text-muted">· extra</span>
          <input aria-label="Extra storage (GB)" inputMode="numeric" value={extraGb} onChange={(e) => edit(setExtraGb)(e.target.value)}
            className="h-8 w-16 rounded-md border border-line bg-white px-2 text-center text-sm tabular-nums" />
          <span className="text-muted">GB</span>
        </>
      )}
      {plan !== 'UNLIMITED' && !isStoragePlan(plan) && (
        <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-2" data-testid={`available-${billing.studioId}`}>
          <span className="text-xs font-medium">
            Available: <b className="tabular-nums">{main + quick + packLeft}</b> events
            {packLeft > 0 && <span className="font-normal text-muted"> ({packLeft} left in pack this month)</span>}
            {' '}+ <b className="tabular-nums">{client}</b> client
          </span>
          <CreditStepper label="Main" value={main} busy={busy} onStep={(d) => edit(setMain)(main + d)} />
          <CreditStepper label="Quick" value={quick} busy={busy} onStep={(d) => edit(setQuick)(quick + d)} />
          <CreditStepper label="Client" value={client} busy={busy} onStep={(d) => edit(setClient)(client + d)} />
        </div>
      )}
      {(dirty || saved || error) && (
        <div className="flex w-full flex-wrap items-center justify-end gap-3 border-t border-line pt-2">
          {error && <span className="mr-auto text-xs text-red-700">{error}</span>}
          {dirty && <span className="mr-auto text-xs text-amber-800">Not saved yet</span>}
          {saved && !dirty && <span role="status" className="text-xs text-emerald-700">Saved ✓</span>}
          {dirty && <Button onClick={reset} disabled={busy}>Cancel</Button>}
          {dirty && <Button variant="primary" onClick={() => void save()} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>}
        </div>
      )}
    </div>
  )
}
