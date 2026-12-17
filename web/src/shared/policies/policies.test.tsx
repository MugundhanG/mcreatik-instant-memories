import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ContactPage from './ContactPage'
import PricingPage from './PricingPage'
import RefundsPage from './RefundsPage'
import TermsPage from './TermsPage'

describe('Policy pages', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the current Main / Quick prices and the monthly packs from the server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      perEventPrice: 2499, monthlyPrice: 5000, monthlyEvents: 4, extraEventPrice: 999, currency: 'INR',
      packages: { main: 2499, quick: 1499, main2: 3499, main4: 4999, quick2: 2499, quick4: 3999, upgrade: 1000, upgradeGuests: 300,
        storageGb: 15, freeStorageGb: 5, clientSetup: 250, activeMonths: 3,
    main2Extra: 1499, main4Extra: 999, quick2Extra: 999, quick4Extra: 799, quickPackMain: 1499, faceSearchMain: 499, faceSearchQuick: 299, facePackMain2: 500, facePackMain4: 1000, facePackQuick2: 500, facePackQuick4: 1000 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    render(<PricingPage />)
    expect((await screen.findAllByText('₹2,499')).length).toBeGreaterThan(0)
    expect(screen.getByText('Main event').parentElement).toHaveTextContent('₹2,499')
    expect(screen.getByText('Quick event').parentElement).toHaveTextContent('₹1,499')
    expect(screen.getByText(/Upgrade it to Main for ₹1,000/)).toBeInTheDocument()
    const main4 = screen.getByRole('row', { name: /Main · 4 events a month/ })
    expect(main4).toHaveTextContent('₹4,999')
    expect(main4).toHaveTextContent('₹1,250')
    expect(main4).toHaveTextContent('₹999') // extra event
    expect(screen.getByRole('row', { name: /Quick · 4 events a month/ })).toHaveTextContent('₹799')
    expect(screen.getByText(/each extra event costs the pack's extra price/)).toBeInTheDocument()
    expect(screen.getByText(/carry over to the next month/)).toBeInTheDocument()
    expect(screen.getByText('Client gallery').parentElement).toHaveTextContent('₹250')
    expect(screen.getByText(/a full wedding of about 2,000 photos kept open for 3 months is ₹1,375/)).toBeInTheDocument()
    expect(screen.getByTestId('face-search-addon')).toHaveTextContent('Find my photos')
    expect(screen.getByTestId('face-search-addon')).toHaveTextContent('₹499 per Main event, ₹299 per Quick event')
    // Pack + Find my photos totals.
    expect(screen.getByRole('row', { name: /Main · 2 events a month/ })).toHaveTextContent('₹3,999')
    expect(main4).toHaveTextContent('₹5,999')
    expect(screen.getByRole('row', { name: /Quick · 2 events a month/ })).toHaveTextContent('₹2,999')
    expect(screen.getByRole('row', { name: /Quick · 4 events a month/ })).toHaveTextContent('₹4,999')
    expect(screen.getByText('With Find my photos')).toBeInTheDocument()
    expect(screen.getByTestId('face-search-addon')).toHaveTextContent('Private gallery')
    expect(screen.getAllByText(/a month per GB of photos/).length).toBeGreaterThan(0)
    expect(screen.getByText(/A Main event includes 5 GB \(about 400 full-quality photos\)/)).toBeInTheDocument()
    expect(screen.getByText(/Galleries stay open for 3 months/)).toBeInTheDocument()
  })

  it('shows the three monthly storage plans, the face search add-on and what happens if a plan ends', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      perEventPrice: 2499, monthlyPrice: 0, monthlyEvents: 0, extraEventPrice: 0, currency: 'INR',
      faceSearchMainPrice: 1499, faceSearchQuickPrice: 699,
      plans: { starterPrice: 999, proPrice: 1999, studioPrice: 3499, starterGb: 200, proGb: 500, studioGb: 1000, proFaceEvents: 3, studioFaceEvents: 8 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    render(<PricingPage />)
    expect(await screen.findByTestId('plan-STARTER')).toHaveTextContent('₹999')
    expect(screen.getByTestId('plan-STARTER')).toHaveTextContent('200 GB of photos')
    expect(screen.getByTestId('plan-PRO')).toHaveTextContent('₹19,990 a year')
    expect(screen.getByTestId('plan-STUDIO')).toHaveTextContent('1 TB of photos')
    expect(screen.getByText(/Unlimited events/)).toBeInTheDocument()
    expect(screen.getByTestId('plan-STARTER')).toHaveTextContent('Find my photos: Not included')
    expect(screen.getByTestId('plan-PRO')).toHaveTextContent('Find my photos: Included on 3 events a month')
    expect(screen.getByTestId('plan-STUDIO')).toHaveTextContent('Included on 8 events a month')
    expect(screen.getByTestId('face-search-addon')).toHaveTextContent('Included with the Pro and Studio plans')
    expect(screen.getByText(/Galleries stay open for guests and couples for 15 more days/)).toBeInTheDocument()
    expect(screen.getByText(/deleted 30 days after the plan ended/)).toBeInTheDocument()
    expect(screen.queryByText('Monthly packs')).not.toBeInTheDocument()
  })

  it('shows only the per-event price (no older monthly plan) if the server sends no packages', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      perEventPrice: 2500, monthlyPrice: 5000, monthlyEvents: 4, extraEventPrice: 999, currency: 'INR',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    render(<PricingPage />)
    expect(await screen.findByText('₹2,500')).toBeInTheDocument()
    expect(screen.queryByText(/Each extra event in a month/)).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/razorpay/i)
  })

  it('holds the space for the prices while they load, so the page does not jump', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    render(<PricingPage />)
    const loading = screen.getByTestId('prices-loading')
    expect(loading.className).toMatch(/min-h-\[\d+px\]/)
    expect(loading.className).toMatch(/sm:min-h-\[\d+px\]/)
    // The intro already says what it will say once the plans arrive.
    expect(screen.getByText(/Studios take a monthly plan/)).toBeInTheDocument()
  })

  it('says so when prices cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    render(<PricingPage />)
    expect(await screen.findByText(/Prices could not be loaded/)).toBeInTheDocument()
  })

  it('states the refund promise and how to contact', () => {
    render(<RefundsPage />)
    expect(screen.getByRole('heading', { name: 'Events you buy never expire' })).toBeInTheDocument()
    expect(screen.getByText(/5–7 working days/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'connect@mcreatik.com' }).length).toBeGreaterThan(0)
  })

  it('terms make the studio responsible for telling guests about face search', () => {
    render(<TermsPage />)
    expect(screen.getByRole('heading', { name: 'Face search (optional add-on)' })).toBeInTheDocument()
    expect(screen.getByText(/You must tell guests at your event that face search is on/)).toBeInTheDocument()
    expect(screen.getByText(/Find your photos with a selfie/)).toBeInTheDocument()
    expect(screen.getByText(/random match code is kept on the guest's phone and on our server, linked to their face matches/)).toHaveTextContent(/"Forget me"/)
  })

  it('renders the terms and contact pages with links to every policy', () => {
    render(<TermsPage />)
    expect(screen.getByRole('heading', { name: 'Terms of service' })).toBeInTheDocument()
    for (const name of ['Pricing', 'Terms', 'Refunds', 'Privacy', 'Contact']) {
      expect(screen.getByRole('navigation', { name: 'Policies' })).toHaveTextContent(name)
    }
    render(<ContactPage />)
    expect(screen.getAllByRole('link', { name: '+91 99527 58545' })[0]).toHaveAttribute('href', 'https://wa.me/919952758545')
    expect(screen.getByText(/Ramapuram, Chennai, Tamil Nadu 600089/)).toBeInTheDocument()
  })
})
