import { useEffect, useState, type FormEvent } from 'react'
import { adminApi, ApiError } from '../lib/api'
import type { BillingSummary, PlanStatus, StoragePlan } from '../lib/types'
import { qrSvg } from '../shared/qr'
import { formatGb, isStoragePlan, rupees, sizeLabel, STORAGE_PLAN_NAME, STORAGE_PLANS, storagePlanAmount, storagePlanGb, storagePlanPrice, planFaceLabel, upiLink } from './plans'
import { Button, ErrorText, inputClass } from './ui'

/** Plans are paid monthly or yearly (a year costs 10 months). */
const MONTH_CHOICES = [1, 12]

/**
 * Choose, renew or change a monthly storage plan: the plan, how many months (a year costs 10), then McreatiK's UPI QR
 * and the transaction ID. The total is the server's own quote, which credits the unused days of a plan being changed.
 */
export function StoragePlanDialog({ billing, status, initialPlan, reason, onPaid, onClose }: {
  billing: BillingSummary
  status: PlanStatus
  initialPlan?: StoragePlan
  /** Why it opened, e.g. the message of a refused new event. */
  reason?: string
  onPaid: () => void
  onClose: () => void
}) {
  const plans = status.plans
  const current = isStoragePlan(status.plan) ? status.plan : null
  const fits = (p: StoragePlan) => status.usedBytes <= (storagePlanGb(p, plans) + status.extraGb) * 1024 ** 3
  const [plan, setPlan] = useState<StoragePlan>(initialPlan ?? current ?? STORAGE_PLANS.find(fits) ?? 'STUDIO')
  const [months, setMonths] = useState(1)
  const [amount, setAmount] = useState(() => storagePlanAmount(plan, plans, months))
  const [quoteError, setQuoteError] = useState<string | null>(null)
  const [utr, setUtr] = useState('')
  const [qr, setQr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [held, setHeld] = useState(false)

  const full = storagePlanAmount(plan, plans, months)
  const label = `${STORAGE_PLAN_NAME[plan]} ${months === 12 ? 'yearly' : 'monthly'}`
  const link = billing.upiId && !quoteError ? upiLink(billing.upiId, billing.payeeName, amount, label) : null

  useEffect(() => {
    let active = true
    adminApi.quote({ item: 'PLAN', plan, quantity: months })
      .then((q) => { if (active) { setAmount(q.amount); setQuoteError(null) } })
      .catch((e) => {
        if (!active) return
        setAmount(storagePlanAmount(plan, plans, months))
        setQuoteError(e instanceof ApiError && e.code === 'TOO_SMALL' ? e.message : null)
      })
    return () => { active = false }
  }, [plan, months, plans])

  useEffect(() => {
    if (!link) return
    let active = true
    qrSvg(link).then((s) => active && setQr(s))
    return () => { active = false }
  }, [link])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const payment = await adminApi.payByUpi({ item: 'PLAN', plan, quantity: months }, utr)
      if (payment.applied === false) {
        setHeld(true)
        setBusy(false)
      } else {
        onPaid()
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the payment')
      setBusy(false)
    }
  }

  const title = current ? (current === plan ? `Renew ${STORAGE_PLAN_NAME[plan]}` : 'Change your plan') : 'Choose a monthly plan'
  return (
    <div className="anim-fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="anim-sheet-up max-h-[95dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-semibold">{title}</p>
            <p className="mt-1 text-sm text-muted">{reason ?? 'Unlimited events. Your galleries stay open as long as you keep the plan. Pay only for the storage you need.'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 -mr-1 flex size-9 items-center justify-center rounded-full text-xl text-muted hover:bg-stone-100">×</button>
        </div>

        <div className="mt-4 space-y-4">
          <div role="radiogroup" aria-label="Plan" className="grid grid-cols-3 gap-2">
            {STORAGE_PLANS.map((p) => (
              <button key={p} type="button" role="radio" aria-checked={plan === p} onClick={() => setPlan(p)} data-testid={`plan-${p}`}
                className={`rounded-xl border p-3 text-left transition-colors ${plan === p ? 'border-ink bg-stone-50' : 'border-line hover:border-stone-400'} ${fits(p) ? '' : 'opacity-60'}`}>
                <span className="block text-sm font-semibold">{STORAGE_PLAN_NAME[p]}</span>
                <span className="block text-xs text-muted">{sizeLabel(storagePlanGb(p, plans))}</span>
                <span className="mt-1 block text-sm tabular-nums">{rupees(storagePlanPrice(p, plans))}<span className="text-xs text-muted">/mo</span></span>
                <span className={`mt-1 block text-[11px] leading-tight ${p === 'STARTER' ? 'text-muted' : 'text-emerald-700'}`}>{p === 'STARTER' ? 'No Find my photos' : 'Find my photos'}</span>
                {current === p && <span className="mt-1 block text-[11px] font-medium text-[#8a5a1c]">Your plan</span>}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">You use {formatGb(status.usedBytes)} now{status.extraGb > 0 ? `, and McreatiK adds ${status.extraGb} GB to any plan` : ''}.</p>

          <div>
            <p className="mb-1.5 text-sm font-medium">Billing</p>
            <div role="radiogroup" aria-label="Months" className="grid grid-cols-2 gap-1.5 text-sm">
              {MONTH_CHOICES.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={months === m} onClick={() => setMonths(m)}
                  className={`rounded-lg border px-1 py-2 text-center ${months === m ? 'border-ink bg-stone-50 font-medium' : 'border-line hover:border-stone-400'}`}>
                  {m === 12 ? 'Yearly' : 'Monthly'}
                  <span className="block text-xs text-muted">{m === 12 ? `${rupees(storagePlanPrice(plan, plans) * 10)} a year` : `${rupees(storagePlanPrice(plan, plans))} a month`}</span>
                  {m === 12 && <span className="block text-[11px] font-medium text-emerald-700">2 months free</span>}
                </button>
              ))}
            </div>
          </div>

          {quoteError ? (
            <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" data-testid="too-small">{quoteError}</p>
          ) : (
            <div className="flex items-baseline justify-between rounded-xl bg-stone-50 p-3 text-sm">
              <span className="text-muted" data-testid="breakdown">
                {months === 12 ? `${rupees(storagePlanPrice(plan, plans))} × 10 (2 months free)` : `${rupees(storagePlanPrice(plan, plans))} for 1 month`}
                {amount < full && ` − ${rupees(full - amount)} left on your plan`}
              </span>
              <span className="text-xl font-semibold tabular-nums" data-testid="amount">{rupees(amount)}</span>
            </div>
          )}

          {!billing.upiId ? (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Payments are not set up yet. Please contact McreatiK.</p>
          ) : held ? (
            <div className="space-y-3 rounded-lg border border-line p-4 text-center" data-testid="payment-held">
              <p className="font-medium">Thank you, we've got your payment details</p>
              <p className="text-sm text-muted">As this is your first payment, McreatiK checks it in the bank first, usually within a few hours. Your plan starts as soon as it's confirmed.</p>
              <Button variant="primary" className="w-full" onClick={onPaid}>Done</Button>
            </div>
          ) : link && (
            <form onSubmit={submit} className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="size-36 shrink-0 rounded-lg border border-line p-1.5 [&>svg]:size-full" role="img" aria-label={`UPI QR for ${rupees(amount)}`}
                  // SVG generated locally from our own UPI link.
                  dangerouslySetInnerHTML={qr ? { __html: qr } : undefined} />
                <div className="min-w-0 text-sm">
                  <p className="font-medium">1. Pay {rupees(amount)} by UPI</p>
                  <p className="mt-1 text-muted">Scan with any UPI app, or on this phone:</p>
                  <a href={link} className="mt-2 inline-flex h-9 items-center rounded-lg bg-ink px-3.5 text-sm font-medium text-white">Pay with UPI app</a>
                  <p className="mt-2 truncate text-xs text-muted" title={billing.upiId}>To {billing.payeeName ? `${billing.payeeName} · ` : ''}{billing.upiId}</p>
                </div>
              </div>
              <label className="block text-sm">
                <span className="font-medium">2. Enter the UPI transaction ID</span>
                <span className="block text-xs text-muted">The 12-digit UTR / reference number shown in your UPI app after paying.</span>
                <input className={`${inputClass} mt-1.5 font-mono`} required inputMode="numeric" value={utr} onChange={(e) => setUtr(e.target.value)} placeholder="e.g. 418299301122" />
              </label>
              <ErrorText>{error}</ErrorText>
              <Button type="submit" variant="primary" disabled={busy || utr.trim().length < 8} className="w-full">
                {busy ? 'Saving…' : `I've paid ${rupees(amount)}`}
              </Button>
            </form>
          )}
          <p className="text-center text-xs text-muted">
            <b className="font-medium text-ink">Find my photos</b> (AI face search for guests): Pro {planFaceLabel('PRO', plans).toLowerCase()}, Studio {planFaceLabel('STUDIO', plans).toLowerCase()}.
            {' '}<a href="/pricing" target="_blank" rel="noreferrer" className="underline underline-offset-2">Pricing</a>
            {' · '}<a href="/refunds" target="_blank" rel="noreferrer" className="underline underline-offset-2">Refunds</a>
          </p>
        </div>
      </div>
    </div>
  )
}
