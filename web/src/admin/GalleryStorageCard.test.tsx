import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BillingSummary, EventDetail } from '../lib/types'
import { BuyEventsDialog } from './BuyEventsDialog'
import { GalleryStorageCard } from './GalleryStorageCard'
import { monthsLeft } from './plans'

const GB = 1024 ** 3

const billing: BillingSummary = {
  plan: 'PER_EVENT', free: false, monthlyQuota: 0, usedThisMonth: 0, credits: 0, unitPrice: 2499, quickUnitPrice: 1499, monthlyPrice: 0,
  upiId: 'mcreatik@okicici', payeeName: 'McreatiK', payments: [],
  mainCredits: 0, quickCredits: 0, carryOver: 0, packActive: false, planPaidUntil: null, clientCredits: 0,
  prices: { main: 2499, quick: 1499, main2: 3499, main4: 4999, quick2: 2499, quick4: 3999, upgrade: 1000, upgradeGuests: 300,
    storageGb: 15, freeStorageGb: 5, clientSetup: 250, activeMonths: 3,
    main2Extra: 1499, main4Extra: 999, quick2Extra: 999, quick4Extra: 799, quickPackMain: 1499 },
}

const event = (over: Partial<EventDetail> = {}): EventDetail => ({
  id: 'e1', name: 'Arun & Priya', slug: 'arun-priya', eventDate: '2026-11-01', startTime: null, endTime: null, status: 'LIVE',
  coverPhotoId: null, coverUrl: null, galleryUrl: 'https://live.test/e/arun-priya', retentionUntil: '2027-05-31',
  createdAt: '', updatedAt: '', ownerId: 's1', ownerName: null, eventType: 'MAIN', activeUntil: '2027-05-01',
  storageQuotaGb: 5, storageBytes: 0, storageLocked: false, expired: false, ...over,
})

describe('Gallery & storage', () => {
  // Storage is charged per month for what is left of the gallery: fix "today" so the prices don't drift.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-06T10:00:00'))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('charges storage for the months a gallery has left, rounded up', () => {
    const now = new Date('2026-11-06T10:00:00')
    expect(monthsLeft('2027-05-06', 6, now)).toBe(6)
    expect(monthsLeft('2027-05-01', 6, now)).toBe(6)
    expect(monthsLeft('2027-01-07', 6, now)).toBe(3)
    expect(monthsLeft('2026-11-09', 6, now)).toBe(1)
    expect(monthsLeft('2026-10-01', 6, now)).toBe(1)
    expect(monthsLeft(null, 6, now)).toBe(6)
  })

  it('shows use of the included storage, how long it stays open, and what keeping it longer costs', () => {
    render(<GalleryStorageCard event={event()} billing={billing} bytes={2.5 * GB} onChanged={vi.fn()} />)
    expect(screen.getByTestId('storage-card')).toHaveTextContent('2.5 GB used of 5 GB')
    expect(screen.getByRole('progressbar', { name: 'Storage used' })).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByTestId('active-until')).toHaveTextContent('Open until 1 May 2027')
    expect(screen.getByRole('button', { name: 'Change storage & months' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Keep more months/ })).not.toBeInTheDocument()
    expect(screen.queryByTestId('storage-over')).not.toBeInTheDocument()
    expect(screen.getByTestId('storage-card')).toHaveTextContent('₹15 per GB a month (₹90 per GB for the 6 months this gallery has left)')
  })

  it('tells a live event over its free storage the GB, price and date, and a locked one that the couple waits', () => {
    const { rerender } = render(<GalleryStorageCard event={event()} billing={billing} bytes={8.2 * GB} onChanged={vi.fn()} />)
    expect(screen.getByTestId('storage-over')).toHaveTextContent('Add 5 GB (₹450) by 15 November 2026')
    expect(screen.getByTestId('storage-over')).toHaveTextContent('Uploads are never stopped')
    rerender(<GalleryStorageCard event={event({ storageLocked: true })} billing={billing} bytes={8.2 * GB} onChanged={vi.fn()} />)
    expect(screen.getByTestId('storage-over')).toHaveTextContent("The couple's gallery is paused")
  })

  it('asks a new client gallery for storage, and says when a gallery has closed', () => {
    const { rerender } = render(<GalleryStorageCard event={event({ eventType: 'CLIENT', storageQuotaGb: 0 })} billing={billing} bytes={0} onChanged={vi.fn()} />)
    expect(screen.getByText('Add storage to start uploading photos to this client gallery.')).toBeInTheDocument()
    rerender(<GalleryStorageCard event={event({ expired: true })} billing={billing} bytes={GB} onChanged={vi.fn()} />)
    expect(screen.getByTestId('active-until')).toHaveTextContent('Closed on 1 May 2027')
    expect(screen.getByTestId('active-until')).toHaveTextContent('Deleted for good on 31 May 2027')
  })

  it('has no limits or prices for McreatiK and unlimited studios', () => {
    render(<GalleryStorageCard event={event()} billing={{ ...billing, free: true }} bytes={20 * GB} onChanged={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Add storage' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('storage-over')).not.toBeInTheDocument()
  })
})

describe('Buying storage, client galleries and 6 more months', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('prices storage packs per GB and pays for exactly what was chosen', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'p' }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    render(<BuyEventsDialog billing={billing} purchase={{ item: 'STORAGE', eventId: 'e1', quantity: 10 }} onPaid={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Add storage' })).toBeInTheDocument()
    expect(screen.getByTestId('amount')).toHaveTextContent('₹450')
    await user.click(screen.getByRole('radio', { name: /25 GB/ }))
    expect(screen.getByRole('radio', { name: /25 GB/ })).toHaveTextContent('25 GB')
    expect(screen.getByTestId('amount')).toHaveTextContent('₹1,125')
    await user.type(screen.getByPlaceholderText(/418299301122/), '418299301122')
    await user.click(screen.getByRole('button', { name: "I've paid ₹1,125" }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)))
      .toEqual({ item: 'STORAGE', eventId: 'e1', quantity: 25, utr: '418299301122' })
  })

  it('sells client galleries at the setup price, and more months at all the GB the gallery holds', () => {
    const { unmount } = render(<BuyEventsDialog billing={billing} purchase={{ item: 'CLIENT_SETUP', quantity: 2 }} onPaid={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Client galleries' })).toBeInTheDocument()
    expect(screen.getByTestId('amount')).toHaveTextContent('₹500')
    expect(screen.getByTestId('event-count')).toHaveTextContent('2 galleries')
    unmount()
    render(<BuyEventsDialog billing={billing} purchase={{ item: 'EXTEND', eventId: 'e1', quantity: 3 }} onPaid={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Keep more months' })).toBeInTheDocument()
    expect(screen.getByTestId('amount')).toHaveTextContent('₹135')
    expect(screen.getByTestId('months-count')).toHaveTextContent('3 months')
  })

  it('changes storage and months in one dialog: GB only, months only, or both, one total and one payment', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 'p' }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    // 6 months left, counted from the real today (this test's clicks run on the real clock).
    const now = new Date()
    const until = new Date(now.getFullYear(), now.getMonth() + 6, now.getDate() - 5)
    const activeUntil = `${until.getFullYear()}-${String(until.getMonth() + 1).padStart(2, '0')}-${String(until.getDate()).padStart(2, '0')}`
    render(<GalleryStorageCard event={event({ activeUntil })} billing={billing} bytes={2 * GB} onChanged={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Add storage' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change storage & months' }))
    expect(screen.getByRole('dialog', { name: 'Change storage & months' })).toBeInTheDocument()
    // 10 GB × ₹15 × 6 months left.
    expect(screen.getByTestId('amount')).toHaveTextContent('₹900')
    await user.click(screen.getByRole('button', { name: 'More months' }))
    await user.click(screen.getByRole('button', { name: 'More months' }))
    // + (5 + 10) GB × ₹15 × 2 added months.
    expect(screen.getByTestId('amount')).toHaveTextContent('₹1,350')
    expect(screen.getByTestId('breakdown')).toHaveTextContent('15 GB × ₹15 × 2 added months')
    // Months only: choose no storage.
    await user.click(screen.getByRole('radio', { name: 'None' }))
    expect(screen.getByTestId('amount')).toHaveTextContent('₹150')
    // Neither: nothing to pay.
    await user.click(screen.getByRole('button', { name: 'Fewer months' }))
    await user.click(screen.getByRole('button', { name: 'Fewer months' }))
    await user.type(screen.getByPlaceholderText(/418299301122/), '418299301122')
    expect(screen.getByRole('button', { name: "I've paid ₹0" })).toBeDisabled()
    await user.click(screen.getByRole('radio', { name: '25 GB' }))
    await user.click(screen.getByRole('button', { name: "I've paid ₹2,250" }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)))
      .toMatchObject({ item: 'STORAGE_EXTEND', eventId: 'e1', storageGb: 25, months: 0, utr: '418299301122' })
  })
})
