import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BillingSummary, EventDetail, PlanStatus } from '../lib/types'
import { GalleryStorageCard } from './GalleryStorageCard'
import { StoragePlanBar } from './StoragePlanBar'
import { StoragePlanDialog } from './StoragePlanDialog'

const GB = 1024 ** 3
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const plans = { starterPrice: 999, proPrice: 1999, studioPrice: 3499, starterGb: 200, proGb: 500, studioGb: 1000 }

const status = (over: Partial<PlanStatus> = {}): PlanStatus => ({
  plan: 'PRO', storagePlan: true, active: true, paidUntil: '2099-01-10', usedBytes: 100 * GB, limitGb: 500, extraGb: 0,
  offlineOn: '2099-01-25', deleteOn: '2099-02-09', plans, free: false, ...over,
})

const billing: BillingSummary = {
  plan: 'PRO', free: false, monthlyQuota: 0, usedThisMonth: 0, credits: 0, unitPrice: 2499, quickUnitPrice: 1499, monthlyPrice: 0,
  upiId: 'mcreatik@okicici', payeeName: 'McreatiK', payments: [],
  mainCredits: 0, quickCredits: 0, carryOver: 0, packActive: true, planPaidUntil: '2099-01-10', clientCredits: 0,
  prices: { main: 2499, quick: 1499, main2: 3499, main4: 4999, quick2: 2499, quick4: 3999, upgrade: 1000, upgradeGuests: 300,
    storageGb: 15, freeStorageGb: 25, clientSetup: 250, activeMonths: 3,
    main2Extra: 1499, main4Extra: 999, quick2Extra: 999, quick4Extra: 799, quickPackMain: 1499, faceSearchMain: 1499, faceSearchQuick: 699 },
}

const event = (over: Partial<EventDetail> = {}): EventDetail => ({
  id: 'e1', name: 'Arun & Priya', slug: 'arun-priya', eventDate: '2026-11-01', startTime: null, endTime: null, status: 'COMPLETED',
  coverPhotoId: null, coverUrl: null, galleryUrl: 'https://live.test/e/arun-priya', retentionUntil: null,
  createdAt: '', updatedAt: '', ownerId: 's1', ownerName: null, eventType: 'MAIN', activeUntil: null,
  storageQuotaGb: 0, storageBytes: 0, storageLocked: false, expired: false, ...over,
})

afterEach(() => vi.unstubAllGlobals())

describe('Storage plan bar', () => {
  it('shows the storage used of the plan', () => {
    render(<StoragePlanBar status={status()} onChoose={() => {}} />)
    expect(screen.getByTestId('plan-usage')).toHaveTextContent('Pro plan · 100 GB of 500 GB used')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '20')
    expect(screen.queryByTestId('plan-ended')).not.toBeInTheDocument()
  })

  it('warns when nearly full and explains how to free space', () => {
    render(<StoragePlanBar status={status({ usedBytes: 420 * GB })} onChoose={() => {}} />)
    expect(screen.getByTestId('storage-nearly-full')).toHaveTextContent("deleting an old event's photos")
  })

  it('an ended plan says when galleries go offline and when photos are deleted, with renew', async () => {
    const onChoose = vi.fn()
    render(<StoragePlanBar status={status({ active: false, paidUntil: '2026-01-01', offlineOn: '2099-01-16', deleteOn: '2099-01-31' })} onChoose={onChoose} />)
    const ended = screen.getByTestId('plan-ended')
    expect(ended).toHaveTextContent('New photos and new events are paused')
    expect(ended).toHaveTextContent('16 Jan 2099')
    expect(ended).toHaveTextContent('31 Jan 2099')
    await userEvent.click(screen.getByRole('button', { name: 'Renew · ₹1,999' }))
    expect(onChoose).toHaveBeenCalledWith('PRO')
  })

  it('studios on an older plan are offered the monthly plans', () => {
    render(<StoragePlanBar status={status({ plan: 'PER_EVENT', storagePlan: false, limitGb: 0 })} onChoose={() => {}} />)
    expect(screen.getByTestId('plans-offer')).toHaveTextContent('From ₹999 a month for 200 GB')
  })
})

describe('Choosing a plan', () => {
  it('prices months from the server, a year as 10 months, and pays by UPI', async () => {
    const calls: { path: string; body: unknown }[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      calls.push({ path, body })
      if (path === '/api/admin/billing/quote') return json({ amount: (body.plan === 'STUDIO' ? 3499 : 999) * (body.quantity === 12 ? 10 : body.quantity) })
      if (path === '/api/admin/billing/payments') return json({ id: 'p1', applied: true }, 201)
      return json(null)
    }))
    const onPaid = vi.fn()
    const user = userEvent.setup()
    render(<StoragePlanDialog billing={{ ...billing, plan: 'PER_EVENT' }} status={status({ plan: 'PER_EVENT', storagePlan: false, usedBytes: 0 })} onPaid={onPaid} onClose={() => {}} />)
    expect(screen.getByRole('radio', { name: /Starter/ })).toHaveAttribute('aria-checked', 'true')
    await waitFor(() => expect(screen.getByTestId('amount')).toHaveTextContent('₹999'))
    await user.click(screen.getByRole('radio', { name: /Yearly/ }))
    await waitFor(() => expect(screen.getByTestId('amount')).toHaveTextContent('₹9,990'))
    await user.click(screen.getByRole('radio', { name: /Studio/ }))
    await waitFor(() => expect(screen.getByTestId('amount')).toHaveTextContent('₹34,990'))
    await user.type(screen.getByRole('textbox'), '418299301122')
    await user.click(screen.getByRole('button', { name: "I've paid ₹34,990" }))
    await waitFor(() => expect(onPaid).toHaveBeenCalled())
    expect(calls.find((c) => c.path === '/api/admin/billing/payments')?.body).toMatchObject({ item: 'PLAN', plan: 'STUDIO', quantity: 12, utr: '418299301122' })
  })

  it('a plan too small for the photos says so and offers no payment', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ code: 'TOO_SMALL', message: 'You store 300.0 GB: Starter holds 200 GB.' }, 409)))
    render(<StoragePlanDialog billing={billing} status={status({ usedBytes: 300 * GB })} initialPlan="STARTER" onPaid={() => {}} onClose={() => {}} />)
    expect(await screen.findByTestId('too-small')).toHaveTextContent('Starter holds 200 GB')
    expect(screen.queryByRole('button', { name: /I've paid/ })).not.toBeInTheDocument()
  })
})

describe('An event on a storage plan', () => {
  it('counts toward the plan and deletes its photos only after typing the event name', async () => {
    const calls: { path: string; body: unknown }[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ path: new URL(String(input)).pathname, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
      return new Response(null, { status: 204 })
    }))
    const onChanged = vi.fn()
    const user = userEvent.setup()
    render(<GalleryStorageCard event={event()} billing={billing} bytes={12 * GB} onChanged={onChanged} />)
    expect(screen.getByTestId('storage-card')).toHaveTextContent("counted in your Pro plan's storage")
    await user.click(screen.getByRole('button', { name: 'Delete photos to free storage' }))
    const remove = screen.getByRole('button', { name: /Delete 12 GB of photos/ })
    expect(remove).toBeDisabled()
    await user.type(screen.getByLabelText('Event name to confirm'), 'Arun & Priya')
    await user.click(remove)
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(calls[0]).toEqual({ path: '/api/admin/events/e1/delete-photos', body: { confirmName: 'Arun & Priya' } })
  })

  it('a free trial event shows its 5 GB and closing date, and offers a plan instead of storage', () => {
    render(<GalleryStorageCard event={event({ freeTrial: true, storageQuotaGb: 5, activeUntil: '2026-12-24', status: 'LIVE' })}
      billing={{ ...billing, plan: 'PER_EVENT', packActive: false }} bytes={2 * GB} onChanged={() => {}} />)
    expect(screen.getByTestId('storage-card')).toHaveTextContent("of your free event's 5 GB")
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
    expect(screen.getByTestId('active-until')).toHaveTextContent('24 December 2026')
    expect(screen.queryByRole('button', { name: /Change storage/ })).not.toBeInTheDocument()
  })

  it('a live event cannot be emptied', () => {
    render(<GalleryStorageCard event={event({ status: 'LIVE' })} billing={billing} bytes={2 * GB} onChanged={() => {}} />)
    expect(screen.getByRole('button', { name: 'Delete photos to free storage' })).toBeDisabled()
  })
})
