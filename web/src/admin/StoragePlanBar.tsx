import { useState } from 'react'
import type { PlanStatus, StoragePlan } from '../lib/types'
import { formatGb, isStoragePlan, rupees, sizeLabel, STORAGE_PLAN_NAME, STORAGE_PLANS, storagePlanGb, storagePlanPrice } from './plans'

const GB = 1024 ** 3

function day(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/**
 * A storage-plan studio's plan at a glance: storage used of the plan, paid until, and what happens if it ended.
 * Studios on an older plan see the monthly plans offered instead.
 */
export function StoragePlanBar({ status: s, onChoose }: { status: PlanStatus; onChoose: (plan?: StoragePlan) => void }) {
  const [now] = useState(() => Date.now())
  if (s.free) return null
  if (!s.storagePlan || !isStoragePlan(s.plan)) {
    const smallest = STORAGE_PLANS[0]
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e8d6bc] bg-[#fbf6ef] px-4 py-3 text-sm" data-testid="plans-offer">
        <p>
          <b>Monthly plans:</b> unlimited events, galleries open while you keep the plan. From {rupees(storagePlanPrice(smallest, s.plans))} a month for {sizeLabel(storagePlanGb(smallest, s.plans))}.
        </p>
        <button type="button" onClick={() => onChoose()} className="inline-flex h-9 items-center rounded-lg bg-ink px-3.5 font-medium text-white">See plans</button>
      </div>
    )
  }

  const plan = s.plan
  const limit = s.limitGb * GB
  const percent = limit > 0 ? Math.min(100, Math.round((s.usedBytes / limit) * 100)) : 0
  const daysLeft = s.paidUntil ? Math.ceil((Date.parse(`${s.paidUntil}T23:59:59`) - now) / 86_400_000) : null
  const offline = !s.active && s.offlineOn != null && Date.parse(`${s.offlineOn}T23:59:59`) < now
  const renewLabel = `Renew · ${rupees(storagePlanPrice(plan, s.plans))}`

  return (
    <div className="space-y-2">
      {!s.active && s.paidUntil && (
        <div role="alert" data-testid="plan-ended" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900">
          <p>
            {offline
              ? <>Your galleries are <b>offline</b>: the {STORAGE_PLAN_NAME[plan]} plan ended on {day(s.paidUntil)}. All photos are <b>deleted on {day(s.deleteOn!)}</b>. Renew and every gallery comes back at once.</>
              : <>Your {STORAGE_PLAN_NAME[plan]} plan ended on {day(s.paidUntil)}. New photos and new events are paused. Galleries stay open until <b>{day(s.offlineOn!)}</b>; photos are deleted on {day(s.deleteOn!)}.</>}
          </p>
          <button type="button" onClick={() => onChoose(plan)} className="inline-flex h-9 items-center rounded-lg bg-ink px-3.5 font-medium text-white">{renewLabel}</button>
        </div>
      )}
      {s.active && daysLeft !== null && daysLeft <= 5 && (
        <div role="status" data-testid="renew-soon" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>Your {STORAGE_PLAN_NAME[plan]} plan is paid until <b>{day(s.paidUntil!)}</b>. Renew to keep uploading and creating events.</p>
          <button type="button" onClick={() => onChoose(plan)} className="inline-flex h-9 items-center rounded-lg bg-ink px-3.5 font-medium text-white">{renewLabel}</button>
        </div>
      )}
      <div className="rounded-xl border border-line bg-white px-4 py-3" data-testid="plan-usage">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            <span className="font-medium">{STORAGE_PLAN_NAME[plan]} plan</span>
            {' · '}<b className="tabular-nums">{formatGb(s.usedBytes)}</b> <span className="text-muted">of {sizeLabel(s.limitGb)} used</span>
            {s.active && s.paidUntil && <span className="text-muted"> · paid until {day(s.paidUntil)}</span>}
          </p>
          <button type="button" onClick={() => onChoose(plan)} className="text-sm font-medium text-[#8a5a1c] hover:underline">Renew or change plan</button>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label="Plan storage used" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full rounded-full ${percent >= 100 ? 'bg-red-500' : percent >= 80 ? 'bg-amber-500' : 'bg-[#b37a2c]'}`} style={{ width: `${percent}%` }} />
        </div>
        {percent >= 80 && (
          <p className="mt-2 text-xs text-amber-900" data-testid="storage-nearly-full">
            {percent >= 100 ? 'Your storage is full: new photos for client galleries are paused (live events have a little room left).' : 'Your storage is nearly full.'}
            {' '}Free space by deleting an old event's photos (open the event → Gallery &amp; storage), or move to a bigger plan.
          </p>
        )}
      </div>
    </div>
  )
}
