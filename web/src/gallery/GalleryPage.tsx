import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { track, trackVisit, visitorId, type ActivityType } from '../lib/activity'
import { publicApi } from '../lib/api'
import { loadLikes, saveLikes } from '../lib/likes'
import { formatCount, formatEventDate, splitEventName } from '../lib/format'
import type { Category, PublicPhoto } from '../lib/types'
import { StatusBadge } from './StatusBadge'
import { PhotoGrid } from './PhotoGrid'
import { resolveBrand } from '../shared/brand'
import { PageLoader, ShutterLoader } from '../shared/ShutterLoader'
import { InstagramIcon, InstagramLink } from '../shared/StudioLogo'
import { PhoneIcon, WhatsAppIcon } from '../shared/ContactIcons'
import { formatPhone, telLink, waLink } from '../shared/phone'
import { GalleryUnavailable } from '../shared/GalleryUnavailable'
import { removalRequestLink } from '../shared/privacy'
import { PhotoViewer } from './PhotoViewer'
import { FindMyPhotos } from './FindMyPhotos'
import { useLiveGallery } from './useLiveGallery'
import { useWatermarker } from '../lib/watermark'
import EnvBadge from '../shared/EnvBadge'

/** Guests closer than this to the top see new photos inserted immediately. */
const AUTO_INSERT_SCROLL_PX = 240

export default function GalleryPage() {
  const { slug = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const openedHere = useRef(false)
  const selectedId = params.get('photo')

  // While a photo is open, new arrivals wait behind the "new photos" button so the viewer's index never shifts.
  const viewerOpen = useRef(false)
  useEffect(() => {
    viewerOpen.current = selectedId !== null
  }, [selectedId])
  const shouldShowImmediately = useCallback(() => window.scrollY < AUTO_INSERT_SCROLL_PX && !viewerOpen.current, [])
  const [category, setCategory] = useState<string | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  useEffect(() => {
    let cancelled = false
    publicApi.categories(slug).then((c) => !cancelled && setCategories(c)).catch(() => {})
    return () => {
      cancelled = true
    }
  }, [slug])
  const gallery = useLiveGallery(slug, shouldShowImmediately, category)
  const { event, photos, incoming, status, connection, nextCursor, loadMore, showIncoming } = gallery
  const watermark = useWatermarker({ slug, watermark: event?.watermark, brand: event?.brand, name: event?.name ?? '' })

  // Analytics: one visit per tab, marked as a QR scan when the poster's QR (…?src=qr) opened it.
  const [source] = useState<'qr' | 'link'>(() => (params.get('src') === 'qr' ? 'qr' : 'link'))
  const eventLoaded = !!event
  useEffect(() => {
    if (!eventLoaded) return
    trackVisit(slug, source)
    // Drop ?src=qr so reloads and links copied from the address bar are not counted as scans.
    if (params.has('src')) {
      setParams((p) => {
        p.delete('src')
        return p
      }, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the gallery has loaded
  }, [eventLoaded, slug, source])
  const onActivity = useCallback(
    (type: ActivityType, photoId?: string) => track(slug, { type, photoId }),
    [slug],
  )

  const [likes, setLikes] = useState<Set<string>>(() => loadLikes(slug))
  const isLiked = useCallback((id: string) => likes.has(id), [likes])
  const toggleLike = useCallback((id: string, source?: 'face') => {
    const next = new Set(likes)
    const liked = !next.delete(id)
    if (liked) next.add(id)
    setLikes(next)
    saveLikes(slug, next)
    track(slug, { type: liked ? 'LIKE' : 'UNLIKE', photoId: id, source })
  }, [likes, slug])
  // Photos opened from "Photos of you": their downloads and likes are counted for the studio's Find my photos stats.
  const onFaceActivity = useCallback(
    (type: ActivityType, photoId?: string) => track(slug, { type, photoId, source: type === 'DOWNLOAD' ? 'face' : undefined }),
    [slug],
  )
  const toggleFaceLike = useCallback((id: string) => toggleLike(id, 'face'), [toggleLike])
  const requestHd = useCallback(
    (photoId: string, name: string, contact: string) =>
      publicApi.requestHq(slug, { photoId, name: name || undefined, contact, visitorId: visitorId() }),
    [slug],
  )

  useEffect(() => {
    if (event) document.title = `${event.name} · Live Gallery`
  }, [event])

  const selectedIndex = selectedId ? photos.findIndex((p) => p.id === selectedId) : -1

  // The open photo was hidden or deleted (caught up after missing the live stream): move to its neighbour, or close.
  const lastShown = useRef<{ id: string; index: number } | null>(null)
  useEffect(() => {
    if (selectedIndex >= 0 && selectedId) {
      lastShown.current = { id: selectedId, index: selectedIndex }
    } else if (selectedId && status === 'ready' && lastShown.current?.id === selectedId) {
      const next = photos[Math.min(lastShown.current.index, photos.length - 1)]
      lastShown.current = null
      setParams(next ? { photo: next.id } : {}, { replace: true })
    }
  }, [selectedId, selectedIndex, photos, status, setParams])

  const open = (photo: PublicPhoto) => {
    openedHere.current = true
    setParams({ photo: photo.id }) // pushes history: the phone's back button closes the viewer
  }
  const close = useCallback(() => {
    if (openedHere.current) {
      openedHere.current = false
      navigate(-1)
    } else {
      setParams({}, { replace: true })
    }
  }, [navigate, setParams])
  const changeIndex = useCallback(
    (i: number) => setParams({ photo: photos[i].id }, { replace: true }),
    [photos, setParams],
  )

  const revealIncoming = () => {
    showIncoming()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (status === 'loading') {
    return (
      <PageLoader label="Loading gallery" />
    )
  }

  if (status === 'unavailable') {
    return <GalleryUnavailable message={gallery.unavailableMessage ?? 'Please contact your photographer.'} />
  }

  if (status === 'not-found' || status === 'error' || !event) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center px-8 text-center">
        <p className="font-display text-3xl">{status === 'not-found' ? 'This gallery isn’t available' : 'Something went wrong'}</p>
        <p className="mt-3 max-w-sm text-sm text-muted">
          {status === 'not-found'
            ? 'Please check the QR code or link, or ask your photographer.'
            : 'Please check your connection and try again.'}
        </p>
        {status === 'error' && (
          <button type="button" onClick={() => window.location.reload()} className="mt-6 rounded-full border border-ink px-5 py-2 text-sm">
            Try again
          </button>
        )}
      </main>
    )
  }

  const { names, occasion } = splitEventName(event.name)
  const date = formatEventDate(event.eventDate)
  const brand = resolveBrand(event.brand)
  const contactText = `Hi ${brand.name}, I saw your photos at ${event.name} and would like to know about booking you for an event.`
  // The photographer's chosen cover; until one is set, the newest photo.
  const cover = event.coverUrl ?? photos[0]?.webUrl ?? null
  // Its small version is on screen almost at once (a phone on 4G waits seconds for the full one), like the photo viewer.
  const coverThumb = event.coverUrl ? (event.coverThumbnailUrl ?? null) : (photos[0]?.thumbnailUrl ?? null)
  // Private gallery: guests see only the photos a selfie finds them in (Find my photos is the whole page).
  const isPrivate = !!event.privateGallery && !!event.faceSearch

  return (
    <div className="min-h-dvh">
      <EnvBadge corner />
      <header className="relative h-[68svh] max-h-[640px] min-h-[420px] overflow-hidden bg-[#3a2a20] text-white">
        {cover ? (
          <>
            {coverThumb && <img src={coverThumb} alt="" aria-hidden="true" className="absolute inset-0 size-full object-cover" />}
            <img src={cover} alt="" data-testid="gallery-cover" className="absolute inset-0 size-full object-cover" />
          </>
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_60%_35%,rgba(255,240,210,0.45),transparent_45%),linear-gradient(160deg,#c9a27a,#6d4a35_60%,#2e211a)]" />
        )}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.45)_0%,transparent_28%,transparent_45%,rgba(0,0,0,0.8)_100%)]" />
        {/* McreatiK's light logo sits straight on the photo; a studio's logo (any colours) on a light card. */}
        {brand.heroLogo && (brand.heroLogoOnCard ? (
          <span className="absolute top-4 left-4 rounded-xl bg-white/90 p-2 shadow-[0_2px_10px_rgba(0,0,0,0.25)] sm:top-6 sm:left-6">
            <img src={brand.heroLogo} alt={brand.name} data-testid="brand-logo" className="h-10 w-auto max-w-[160px] object-contain sm:h-12" />
          </span>
        ) : (
          <img src={brand.heroLogo} alt={brand.name} data-testid="brand-logo" className="absolute top-4 left-4 h-14 w-auto opacity-90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)] sm:top-6 sm:left-6 sm:h-16" />
        ))}
        <div className="absolute inset-x-0 bottom-0 px-6 pb-12 sm:px-10 sm:pb-14">
          <p className="text-[11px] font-semibold tracking-[0.35em] text-[#f3dfb4] uppercase" data-testid="brand-name">{brand.name}</p>
          <h1 className="mt-2 font-display text-[44px] leading-[1.02] font-medium text-balance sm:text-6xl">{names}</h1>
          <p className="mt-2 text-sm text-white/85">{occasion ? `${occasion} · ${date}` : date}</p>
        </div>
      </header>

      <div className="relative z-10 mx-3 -mt-6 flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.12)] sm:mx-auto sm:max-w-xl">
        <StatusBadge status={event.status} connection={connection} />
        <span className="shrink-0 text-xs whitespace-nowrap text-muted">
          {isPrivate ? 'Private gallery' : event.photoCount > 0 ? `${formatCount(event.photoCount)} photos` : 'Photos coming soon'}
        </span>
        {brand.instagram && (
          <InstagramLink handle={brand.instagram} onClick={() => onActivity('INSTAGRAM')} className="-my-1 -mr-1 flex size-8 shrink-0 items-center justify-center rounded-full text-[#b37a2c] hover:bg-stone-100">
            <InstagramIcon className="size-[18px]" />
            <span className="sr-only">Follow @{brand.instagram} on Instagram</span>
          </InstagramLink>
        )}
      </div>

      {brand.phone && (
        <div className="mx-3 mt-3 flex items-center gap-3 rounded-2xl bg-white px-4 py-2.5 shadow-[0_6px_20px_rgba(0,0,0,0.06)] sm:mx-auto sm:max-w-xl" data-testid="contact-card">
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-snug font-semibold text-ink">Book {brand.name} for your event</p>
            <p className="text-xs text-muted tabular-nums">{formatPhone(brand.phone)}</p>
          </div>
          <a href={waLink(brand.phone, contactText)} target="_blank" rel="noreferrer" onClick={() => onActivity('CONTACT')} aria-label={`WhatsApp ${brand.name}`}
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#1f9d55] text-white">
            <WhatsAppIcon className="size-5" />
          </a>
          <a href={telLink(brand.phone)} onClick={() => onActivity('CONTACT')} aria-label={`Call ${brand.name}`}
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line text-ink">
            <PhoneIcon className="size-5" />
          </a>
        </div>
      )}

      {event.faceSearch && (
        <FindMyPhotos event={event} instagram={brand.instagram} onActivity={onFaceActivity} liked={isLiked} onToggleLike={toggleFaceLike} onRequestHd={requestHd} privateMode={isPrivate} />
      )}

      {!isPrivate && incoming.length > 0 && (
        <div className="anim-drop-in sticky top-3 z-30 flex justify-center">
          <button
            type="button"
            onClick={revealIncoming}
            className="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white shadow-lg"
          >
            {incoming.length === 1 ? '1 new photo' : `${incoming.length} new photos`} ↑
          </button>
        </div>
      )}

      {!isPrivate && <main className="pt-4">
        {categories.length > 0 && (
          <div role="tablist" aria-label="Photo categories" className="mb-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
            {[{ id: null, name: 'All' }, ...categories].map((c) => {
              const selected = c.id === category
              return (
                <button key={c.id ?? 'all'} type="button" role="tab" aria-selected={selected} onClick={() => setCategory(c.id)}
                  className={`shrink-0 rounded-full border px-4 py-1.5 text-sm whitespace-nowrap ${selected ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink'}`}>
                  {c.name}
                </button>
              )
            })}
          </div>
        )}
        {photos.length === 0 ? (
          <div className="px-8 py-24 text-center">
            <p className="font-display text-2xl">The first photos will appear here soon</p>
            <p className="mt-2 text-sm text-muted">Keep this page open. New photos show up automatically.</p>
          </div>
        ) : (
          <PhotoGrid photos={photos} onOpen={open} onNearEnd={loadMore} hasMore={nextCursor !== null} />
        )}
        {gallery.loadingMore && <ShutterLoader label="Loading more" className="py-6 [&_svg]:size-8" />}
      </main>}

      <footer className="px-4 pt-10 pb-12 text-center">
        {brand.instagram && <div className="mx-auto mb-6 flex max-w-md items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-[0_6px_24px_rgba(0,0,0,0.08)]">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(45deg,#f09433,#dc2743_50%,#bc1888)] text-white">
            <InstagramIcon className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">Loved these photos?</p>
            <p className="truncate text-xs text-muted">Follow @{brand.instagram} for more</p>
          </div>
          <InstagramLink handle={brand.instagram} onClick={() => onActivity('INSTAGRAM')} className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-medium text-white">Follow</InstagramLink>
        </div>}
        <p className="text-xs text-muted">
          Live gallery by <span className="font-medium text-ink">{brand.name}</span>
        </p>
        {brand.poweredByMcreatik && (
          <p className="mt-1 text-xs tracking-wide text-muted" data-testid="powered-by">Powered by McreatiK</p>
        )}
        <p className="mt-3 text-xs text-muted">
          <a href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</a>
          {' · '}
          <a href={removalRequestLink(event.name)} className="underline underline-offset-2 hover:text-ink">Request a photo removal</a>
        </p>
      </footer>

      {!isPrivate && selectedIndex >= 0 && (
        <PhotoViewer
          photos={photos}
          index={selectedIndex}
          total={event.photoCount}
          eventSlug={event.slug}
          eventName={event.name}
          onIndexChange={changeIndex}
          onClose={close}
          onNearEnd={loadMore}
          instagram={brand.instagram}
          studioName={brand.name}
          onActivity={onActivity}
          liked={isLiked}
          onToggleLike={toggleLike}
          onRequestHd={requestHd}
          watermark={watermark}
          actions={(p) => (
            <a href={removalRequestLink(event.name, p)}
              className="inline-flex h-10 items-center justify-center rounded-full px-4 text-xs text-white/70 underline-offset-4 hover:text-white hover:underline">
              Request removal
            </a>
          )}
        />
      )}
    </div>
  )
}
