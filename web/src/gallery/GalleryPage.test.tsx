import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { liveEvent, mockFetch, MockEventSource, photo } from '../test/mocks'
import { flushActivity } from '../lib/activity'
import GalleryPage from './GalleryPage'

const SLUG = 'arun-priya-7k3d'
const base = `/api/public/events/${SLUG}`

function renderGallery(path = `/e/${SLUG}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/e/:slug" element={<GalleryPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const tiles = () => within(screen.getByTestId('photo-grid')).getAllByRole('listitem')

describe('Live gallery', () => {
  beforeEach(() => {
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource)
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('shows the event name, live indicator and latest photos', async () => {
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: () => ({ photos: [photo(3), photo(2), photo(1)], nextCursor: null }),
    })
    renderGallery()

    expect(await screen.findByRole('heading', { name: 'Arun & Priya Wedding' })).toBeInTheDocument()
    expect(screen.getByText('Live')).toBeInTheDocument()
    expect(screen.getByText('New photos are being added')).toBeInTheDocument()
    expect(tiles()).toHaveLength(3)
    const firstImg = tiles()[0].querySelector('img')!
    expect(firstImg).toHaveAttribute('src', 'https://media.test/thumb/3.jpg')
  })

  it('invites guests to follow the studio on Instagram', async () => {
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: () => ({ photos: [photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    const links = screen.getAllByRole('link', { name: /Follow/ })
    expect(links.length).toBeGreaterThanOrEqual(2) // bar icon + footer button
    for (const link of links) expect(link).toHaveAttribute('href', 'https://www.instagram.com/mcreatik.studios/')
    expect(screen.getByText('Follow @mcreatik.studios for more')).toBeInTheDocument()
  })

  it("shows a client studio's own name, logo and Instagram, powered by McreatiK", async () => {
    mockFetch({
      [base]: () => ({ ...liveEvent, brand: { name: 'Lens & Light', logoUrl: 'https://media.test/branding/logo.png', instagram: 'lenslight.in', mcreatik: false } }),
      [`${base}/photos`]: () => ({ photos: [photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    expect(screen.getByTestId('brand-name')).toHaveTextContent('Lens & Light')
    expect(screen.getByTestId('brand-logo')).toHaveAttribute('src', 'https://media.test/branding/logo.png')
    for (const link of screen.getAllByRole('link', { name: /Follow/ })) {
      expect(link).toHaveAttribute('href', 'https://www.instagram.com/lenslight.in/')
    }
    expect(screen.queryByText(/mcreatik\.studios/)).not.toBeInTheDocument()
    expect(screen.getByTestId('powered-by')).toHaveTextContent('Powered by McreatiK')
    // Guests can read the privacy notice and ask for a photo to be taken down.
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
    const removal = decodeURIComponent(screen.getByRole('link', { name: 'Request a photo removal' }).getAttribute('href')!)
    expect(removal).toMatch(/^mailto:connect@mcreatik\.com\?subject=Photo removal request: /)
    expect(removal).toContain('Gallery: ')
  })

  it("lets guests WhatsApp or call the studio, and counts the tap for the studio's stats", async () => {
    const user = userEvent.setup()
    const calls = mockFetch({
      [base]: () => ({ ...liveEvent, brand: { name: 'Lens & Light', logoUrl: null, instagram: null, mcreatik: false, phone: '+919876543210' } }),
      [`${base}/photos`]: () => ({ photos: [photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    const card = screen.getByTestId('contact-card')
    expect(card).toHaveTextContent('Book Lens & Light')
    // Right under the live bar, before the photos.
    expect(card.compareDocumentPosition(document.querySelector('main')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(card).toHaveTextContent('+91 98765 43210')
    const wa = within(card).getByRole('link', { name: /WhatsApp/ })
    expect(wa.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/)
    expect(decodeURIComponent(wa.getAttribute('href')!)).toContain(`I saw your photos at ${liveEvent.name}`)
    expect(within(card).getByRole('link', { name: /Call/ })).toHaveAttribute('href', 'tel:+919876543210')
    wa.addEventListener('click', (e) => e.preventDefault())
    await user.click(wa)
    flushActivity()
    const sent = (calls.mock.calls as unknown as [string, RequestInit][]).filter(([url]) => String(url).endsWith('/activity')).map(([, init]) => String(init.body))
    expect(sent.join()).toContain('"type":"CONTACT"')
  })

  it('hides the Instagram invites when the studio has no Instagram', async () => {
    mockFetch({
      [base]: () => ({ ...liveEvent, brand: { name: 'Lens & Light', logoUrl: null, instagram: null, mcreatik: false } }),
      [`${base}/photos`]: () => ({ photos: [photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    expect(screen.queryByRole('link', { name: /Follow/ })).not.toBeInTheDocument()
    expect(screen.queryByTestId('brand-logo')).not.toBeInTheDocument()
  })

  it('inserts a new photo in real time without a refresh', async () => {
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: () => ({ photos: [photo(2), photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1))
    expect(MockEventSource.latest().url).toBe(`http://localhost:8080${base}/stream`)

    const p = photo(9)
    act(() => {
      MockEventSource.latest().emit('CONNECTED', {})
      MockEventSource.latest().emit('PHOTO_READY', { eventId: 'e1', photoId: p.id, ...p })
    })

    expect(tiles()).toHaveLength(3)
    expect(tiles()[0].querySelector('img')).toHaveAttribute('src', p.thumbnailUrl)
  })

  it('ignores duplicate PHOTO_READY messages', async () => {
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: () => ({ photos: [photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1))
    const p = photo(1)
    act(() => MockEventSource.latest().emit('PHOTO_READY', { eventId: 'e1', photoId: p.id, ...p }))
    expect(tiles()).toHaveLength(1)
  })

  it('holds new photos behind a button while the guest is scrolled down', async () => {
    const user = userEvent.setup()
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: () => ({ photos: [photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1))

    window.scrollY = 2000
    act(() => {
      for (const n of [5, 6]) {
        const p = photo(n)
        MockEventSource.latest().emit('PHOTO_READY', { eventId: 'e1', photoId: p.id, ...p })
      }
    })
    expect(tiles()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: /2 new photos/ }))
    expect(tiles()).toHaveLength(3)
    expect(tiles()[0].querySelector('img')).toHaveAttribute('src', photo(6).thumbnailUrl)
  })

  it('catches up on photos missed while disconnected', async () => {
    let caughtUp = false
    const fetchMock = mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: (url) => {
        if (url.searchParams.get('after') === 'cursor-2') {
          caughtUp = true
          return { photos: [photo(3), photo(4)], nextCursor: null }
        }
        return { photos: caughtUp ? [photo(4), photo(3), photo(2), photo(1)] : [photo(2), photo(1)], nextCursor: null }
      },
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1))

    act(() => MockEventSource.latest().fail())
    expect(await screen.findByText('Reconnecting…')).toBeInTheDocument()
    act(() => MockEventSource.latest().emit('CONNECTED', {}))

    await waitFor(() => expect(tiles()).toHaveLength(4))
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('after=cursor-2'))).toBe(true)
    expect(screen.getByText('New photos are being added')).toBeInTheDocument()
  })

  it('drops a photo hidden while the phone was disconnected, and closes it if it was open', async () => {
    let hidden = false
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: () => ({ photos: hidden ? [photo(2)] : [photo(2), photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1))
    expect(tiles()).toHaveLength(2)

    hidden = true
    act(() => MockEventSource.latest().fail())
    act(() => MockEventSource.latest().emit('CONNECTED', {}))
    await waitFor(() => expect(tiles()).toHaveLength(1))
  })

  it('removes a photo deleted by the photographer', async () => {
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: () => ({ photos: [photo(2), photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1))
    act(() => MockEventSource.latest().emit('PHOTO_REMOVED', { eventId: 'e1', photoId: photo(2).id }))
    expect(tiles()).toHaveLength(1)
  })

  it('shows a friendly message for unknown or private galleries', async () => {
    mockFetch({})
    renderGallery()
    expect(await screen.findByText('This gallery isn’t available')).toBeInTheDocument()
  })

  it('shows an empty state before the first photo arrives', async () => {
    mockFetch({
      [base]: () => ({ ...liveEvent, photoCount: 0 }),
      [`${base}/photos`]: () => ({ photos: [], nextCursor: null }),
    })
    renderGallery()
    expect(await screen.findByText('The first photos will appear here soon')).toBeInTheDocument()
  })

  it('shows photos uncropped in two columns on a phone, newest first', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 412, configurable: true }) // phone width
    const portrait = { ...photo(3), width: 1365, height: 2048 }
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: () => ({ photos: [portrait, photo(2), photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    const grid = screen.getByTestId('photo-grid')
    expect(grid).toHaveAttribute('data-columns', '2')
    const columns = within(grid).getAllByRole('list')
    expect(columns).toHaveLength(2)
    // Newest at the top of the first column, next two fill the shorter (second) column.
    expect(within(columns[0]).getAllByRole('listitem')).toHaveLength(1)
    expect(within(columns[1]).getAllByRole('listitem')).toHaveLength(2)
    expect(tiles()[0]).toHaveStyle({ aspectRatio: '1365 / 2048' })
  })

  it('uses the cover photo, else the newest photo, behind the event name', async () => {
    mockFetch({
      [base]: () => ({ ...liveEvent, name: 'Gowtham & Sangeetha - Wedding_Reception' }),
      [`${base}/photos`]: () => ({ photos: [photo(2), photo(1)], nextCursor: null }),
    })
    renderGallery()
    expect(await screen.findByRole('heading', { name: 'Gowtham & Sangeetha' })).toBeInTheDocument()
    expect(screen.getByText(/^Wedding Reception · /)).toBeInTheDocument()
    expect(screen.getByTestId('gallery-cover')).toHaveAttribute('src', photo(2).webUrl)
  })

  it('shows the cover\'s small version at once, under the full one that is still loading', async () => {
    mockFetch({
      [base]: () => ({ ...liveEvent, coverUrl: 'https://cdn.test/web/c.jpg', coverThumbnailUrl: 'https://cdn.test/thumb/c.jpg' }),
      [`${base}/photos`]: () => ({ photos: [photo(2)], nextCursor: null }),
    })
    const { container } = renderGallery()
    const full = await screen.findByTestId('gallery-cover')
    expect(full).toHaveAttribute('src', 'https://cdn.test/web/c.jpg')
    const small = container.querySelector('header img[aria-hidden="true"]')
    expect(small).toHaveAttribute('src', 'https://cdn.test/thumb/c.jpg')
    // Underneath: the full cover paints over it when it arrives.
    expect(small!.compareDocumentPosition(full) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('without a chosen cover, uses the newest photo\'s small version under it', async () => {
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/photos`]: () => ({ photos: [photo(2), photo(1)], nextCursor: null }),
    })
    const { container } = renderGallery()
    await screen.findByTestId('gallery-cover')
    expect(container.querySelector('header img[aria-hidden="true"]')).toHaveAttribute('src', photo(2).thumbnailUrl)
  })

  it('shows Completed with a tick instead of the live indicator after the event', async () => {
    mockFetch({
      [base]: () => ({ ...liveEvent, status: 'COMPLETED', live: false }),
      [`${base}/photos`]: () => ({ photos: [photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    expect(screen.queryByText('Live')).not.toBeInTheDocument()
    expect(screen.queryByTestId('live-dot')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('event-status')).getByText('Completed')).toBeInTheDocument()
  })

  it('shows Upcoming before the event starts', async () => {
    mockFetch({
      [base]: () => ({ ...liveEvent, status: 'UPCOMING', live: false, photoCount: 0 }),
      [`${base}/photos`]: () => ({ photos: [], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    expect(within(screen.getByTestId('event-status')).getByText('Upcoming')).toBeInTheDocument()
    expect(screen.getByText('Event starts soon')).toBeInTheDocument()
  })

  it('tells guests when McreatiK has turned the gallery off', async () => {
    const closed = () => new Response(JSON.stringify({ code: 'GALLERY_UNAVAILABLE', message: 'This gallery is currently unavailable. Please contact Lens & Light.' }), { status: 403 })
    mockFetch({ [base]: closed, [`${base}/photos`]: closed })
    renderGallery()
    expect(await screen.findByTestId('gallery-unavailable')).toHaveTextContent('Please contact Lens & Light.')
  })

  it('filters by category chips and reloads from the start', async () => {
    const user = userEvent.setup()
    const calls: string[] = []
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/categories`]: () => [{ id: 'c1', name: 'Couple', position: 0, photos: 1 }],
      [`${base}/photos`]: (url) => {
        calls.push(url.searchParams.get('category') ?? '')
        return url.searchParams.get('category') ? { photos: [photo(1)], nextCursor: null } : { photos: [photo(3), photo(2), photo(1)], nextCursor: null }
      },
    })
    renderGallery()
    const chip = await screen.findByRole('tab', { name: 'Couple' })
    expect(screen.getByRole('tab', { name: 'All' })).toHaveClass('bg-ink')
    await waitFor(() => expect(tiles()).toHaveLength(3))
    await user.click(chip)
    await waitFor(() => expect(tiles()).toHaveLength(1))
    expect(calls).toContain('c1')
    expect(chip).toHaveClass('bg-ink')
  })

  it('hides the chip row when there are no categories', async () => {
    mockFetch({
      [base]: () => liveEvent,
      [`${base}/categories`]: () => [],
      [`${base}/photos`]: () => ({ photos: [photo(1)], nextCursor: null }),
    })
    renderGallery()
    await screen.findByRole('heading', { name: liveEvent.name })
    expect(screen.queryByRole('tab', { name: 'All' })).not.toBeInTheDocument()
  })
})
