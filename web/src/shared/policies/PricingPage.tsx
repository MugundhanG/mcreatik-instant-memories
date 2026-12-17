import { useEffect, useState } from 'react'
import { publicApi } from '../../lib/api'
import type { Prices, PublicPricing, StoragePlans } from '../../lib/types'
import { FACE_SEARCH_MAIN_DEFAULT, FACE_SEARCH_QUICK_DEFAULT, facePackAddOn, packWithFacePrice, planFaceLabel, sizeLabel, STORAGE_PLAN_NAME, STORAGE_PLANS, storagePlanGb, storagePlanPrice } from '../../admin/plans'
import { BUSINESS } from './business'
import { PolicyLayout, Section } from './PolicyLayout'

const UPDATED = '8 December 2026'
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`

function PriceCard({ name, price, unit, body }: { name: string; price: number; unit: string; body: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <p className="font-semibold text-ink">{name}</p>
      <p className="mt-2 text-3xl font-semibold text-ink tabular-nums">{rupees(price)}</p>
      <p className="mt-1 text-sm text-muted">{unit}</p>
      <p className="mt-3 text-sm text-ink/85">{body}</p>
    </div>
  )
}

/** About how many full-quality photos fit (≈12.5 MB each with web versions), rounded. */
const photosIn = (gb: number) => (Math.round((gb * 1024) / 12.5 / 1000) * 1000).toLocaleString('en-IN')

/** The three monthly storage plans, the face search add-on, and what happens if a plan ends. */
function Plans({ plans }: { plans: StoragePlans }) {
  const best: Record<string, string> = { STARTER: 'A few events a month', PRO: 'Busy wedding season', STUDIO: 'Large studios and archives' }
  return (
    <div data-testid="prices">
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {STORAGE_PLANS.map((p) => {
          const gb = storagePlanGb(p, plans)
          return (
            <div key={p} className={`rounded-2xl border bg-white p-5 ${p === 'PRO' ? 'border-ink ring-1 ring-ink' : 'border-line'}`} data-testid={`plan-${p}`}>
              <p className="font-semibold text-ink">{STORAGE_PLAN_NAME[p]}</p>
              <p className="mt-2 text-3xl font-semibold text-ink tabular-nums">{rupees(storagePlanPrice(p, plans))}</p>
              <p className="mt-1 text-sm text-muted">a month · {rupees(storagePlanPrice(p, plans) * 10)} a year</p>
              <p className="mt-3 text-sm font-medium text-ink">{sizeLabel(gb)} of photos</p>
              <p className="text-sm text-ink/85">about {photosIn(gb)} full-quality photos</p>
              <p className="mt-3 text-sm"><span className="font-medium text-ink">Find my photos:</span> <span className={p === 'STARTER' ? 'text-muted' : 'text-ink/85'}>{planFaceLabel(p, plans)}</span></p>
              <p className="mt-2 text-xs text-muted">{best[p]}</p>
            </div>
          )
        })}
      </div>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink/85">
        <li><b className="font-medium">Unlimited events</b> on every plan, each with a live gallery for guests and a private gallery for the couple. Use either or both.</li>
        <li>Galleries stay open for guests and couples as long as you keep your plan. No closing dates per event.</li>
        <li>All your events share the plan's storage. Free space any time by deleting an old event's photos from your dashboard.</li>
        <li>A live event is never cut off: it may go a little past a full plan so the day finishes.</li>
        <li>Pay monthly, or yearly and get 2 months free. Change plan any time: the days left on your current plan are credited.</li>
      </ul>

      <h2 className="mt-8 text-lg font-semibold text-ink">Find my photos, with Pro and Studio</h2>
      <div className="mt-3 rounded-2xl border border-line bg-white p-5" data-testid="face-search-addon">
        <p className="font-semibold text-ink">AI face search for guests</p>
        <p className="mt-1 text-sm text-ink/85">Included with the Pro and Studio plans, at no extra cost. Switch it on or off for each event, as your clients prefer. Not part of Starter or the free event.</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink/85">
          <li>Guests take one selfie with their phone’s front camera and see only the photos they are in. New photos of them appear by themselves.</li>
          <li><b className="font-medium">Private gallery</b> included: guests see no photos until their selfie, then only their own.</li>
          <li>Switch it on per event from your dashboard (Settings → Face search). Once on, the event keeps it, even if you turn it off and on again.</li>
        </ul>
        <p className="mt-2 text-sm text-muted">
          Optional, and guests must agree before using it. Face data is processed in Mumbai, India, only to match photos at that event, and
          deleted with the gallery’s photos. See the <a className="underline underline-offset-4" href="/privacy">privacy notice</a>.
        </p>
      </div>

      <h2 className="mt-8 text-lg font-semibold text-ink">If a plan ends</h2>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink/85">
        <li>New photos and new events pause the day after it ends. Galleries stay open for guests and couples for 15 more days.</li>
        <li>Then the galleries go offline, and all photos are deleted 30 days after the plan ended. We email you before each step.</li>
        <li>Renew any time before then and everything comes back at once, nothing lost.</li>
      </ul>
    </div>
  )
}

/** Main and Quick events, the monthly packs and how they work (older price list). */
function Packages({ k }: { k: Prices }) {
  const packs = [
    ['Main · 2 events a month', k.main2, 2, k.main2Extra, 'MAIN_2'],
    ['Main · 4 events a month', k.main4, 4, k.main4Extra, 'MAIN_4'],
    ['Quick · 2 events a month', k.quick2, 2, k.quick2Extra, 'QUICK_2'],
    ['Quick · 4 events a month', k.quick4, 4, k.quick4Extra, 'QUICK_4'],
  ] as const
  return (
    <div data-testid="prices">
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <PriceCard name="Main event" price={k.main} unit="per event"
          body="Weddings, receptions, big birthdays, big traditional functions and large corporate events." />
        <PriceCard name="Quick event" price={k.quick} unit="per event"
          body={`Engagements, small birthdays, baby showers and small corporate events, up to about ${k.upgradeGuests} guests. Bigger than planned? Upgrade it to Main for ${rupees(k.upgrade)}; the gallery never stops.`} />
      </div>
      <h2 className="mt-8 text-lg font-semibold text-ink">Monthly packs</h2>
      <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs text-muted">
            <tr><th className="px-4 py-2 font-medium">Pack</th><th className="px-4 py-2 text-right font-medium">Per month</th><th className="px-4 py-2 text-right font-medium">Per event</th><th className="px-4 py-2 text-right font-medium">Extra event</th><th className="px-4 py-2 text-right font-medium">With Find my photos</th></tr>
          </thead>
          <tbody>
            {packs.map(([name, price, events, extra, plan]) => (
              <tr key={name} className="border-t border-line">
                <td className="px-4 py-2.5">{name}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{rupees(price)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{rupees(Math.round(price / events))}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{extra ? rupees(extra) : '–'}</td>
                <td className="px-4 py-2.5 text-right tabular-nums" title={`${rupees(facePackAddOn(plan, k))} a month on top of the pack`}>{rupees(packWithFacePrice(plan, k))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink/85">
        <li>A Main pack also covers Quick events; a Quick pack covers Quick events only{k.quickPackMain && k.quickPackMain < k.main ? `, and a Main event costs ${rupees(k.quickPackMain)} instead of ${rupees(k.main)} while the Quick pack is paid up` : ''}.</li>
        <li>Need more events in a month? While your pack is paid up, each extra event costs the pack's extra price (a Main pack's extra price covers Quick events too).</li>
        <li>Unused events in a month carry over to the next month (one month only).</li>
        <li>Packs are paid month by month from your dashboard. If you don't renew, new events are simply charged one by one.</li>
        <li>Events you buy one by one never expire.</li>
      </ul>
      <h2 className="mt-8 text-lg font-semibold text-ink">Add-on</h2>
      <div className="mt-3 rounded-2xl border border-line bg-white p-5" data-testid="face-search-addon">
        <p className="font-semibold text-ink">Find my photos</p>
        <p className="mt-1 text-sm text-ink/85">
          AI face search for guests: {rupees(k.faceSearchMain ?? FACE_SEARCH_MAIN_DEFAULT)} per Main event, {rupees(k.faceSearchQuick ?? FACE_SEARCH_QUICK_DEFAULT)} per Quick event, one by one, or included with a monthly pack at the price in the “With Find my photos” column above.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink/85">
          <li>Guests take one selfie with their phone’s front camera and see only the photos they are in. New photos of them appear by themselves, with no second selfie.</li>
          <li><b className="font-medium">Private gallery</b> included: switch it on and guests see no photos until their selfie, then only their own. Nobody sees the whole gallery. Ideal for families who want privacy.</li>
          <li>With a pack, it is added month by month and covers up to your pack’s events each month: a Main pack’s on Main and Quick events, a Quick pack’s on Quick events. It needs a paid-up pack.</li>
          <li>Switch it on and off per event from your dashboard (Settings → Face search); you are never charged twice for the same event.</li>
        </ul>
        <p className="mt-2 text-sm text-muted">
          Optional, and guests must agree before using it. Face data is processed in Mumbai, India, only to match photos at that event, and
          deleted with the gallery’s photos. See the <a className="underline underline-offset-4" href="/privacy">privacy notice</a>.
        </p>
      </div>
      <h2 className="mt-8 text-lg font-semibold text-ink">Client gallery only</h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <PriceCard name="Client gallery" price={k.clientSetup} unit="setup per gallery, then a monthly plan by gallery size"
          body={`No live event: a private, branded gallery where the couple picks album photos and downloads them in full quality. The monthly plan is ${rupees(k.storageGb)} a month per GB of photos (about 80 full-quality photos per GB, from 5 GB), for as many months as you keep it open. For example, a full wedding of about 2,000 photos kept open for ${k.activeMonths} months is ${rupees(k.clientSetup + 25 * k.storageGb * k.activeMonths)}.`} />
        <PriceCard name="Bigger or longer galleries" price={k.storageGb} unit="a month per GB of photos"
          body={`Every event's gallery stays open for ${k.activeMonths} months. A Main event includes ${k.freeStorageGb} GB (about ${(k.freeStorageGb * 80).toLocaleString('en-IN')} full-quality photos) and a Quick event ${k.freeStorageGbQuick ?? k.freeStorageGb} GB (about ${((k.freeStorageGbQuick ?? k.freeStorageGb) * 80).toLocaleString('en-IN')} photos). For more photos, it's ${rupees(k.storageGb)} a month per extra GB for the months the gallery has left. Uploads at a live event are never stopped.`} />
      </div>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink/85">
        <li>Galleries stay open for {k.activeMonths} months. Keep one open for as many more months as you like, at {rupees(k.storageGb)} a month per GB of its photos.</li>
        <li>A gallery that isn't kept longer closes at the end of its period, and its photos are deleted 30 days later. The event record is kept.</li>
      </ul>
    </div>
  )
}

/** Public prices, read live from the billing settings so this page always matches what studios are charged. */
export default function PricingPage() {
  const [p, setP] = useState<PublicPricing | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    publicApi.pricing().then(setP, () => setFailed(true))
  }, [])

  return (
    <PolicyLayout title="Pricing" updated={UPDATED}>
      <p className="mt-6 text-[15px] leading-relaxed text-ink/85">
        {BUSINESS.product} gives photography studios a live QR photo gallery for each event, a private client portal and a
        desktop uploader for cameras. {!p || p.plans ? 'Studios take a monthly plan by the storage they need, with unlimited events.' : 'Studios pay per event (Main or Quick), or take a monthly pack.'}
      </p>

      <p className="mt-4">
        <a href="/admin/signup" className="inline-flex h-11 items-center rounded-lg bg-ink px-5 text-sm font-medium text-white" data-testid="start-free">Create a studio account: first event free</a>
        <span className="mt-2 block text-xs text-muted">The free event holds 5 GB of photos (about 400) and stays open 14 days. No card or payment needed.</span>
      </p>

      {failed && <p className="mt-6 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Prices could not be loaded right now. Please refresh, or contact us.</p>}
      {/* Holds the plans' height (phone, then wider screens) so the page does not jump when the prices arrive. */}
      {!p && !failed && <p className="mt-6 min-h-[1750px] text-sm text-muted sm:min-h-[1050px]" data-testid="prices-loading">Loading prices…</p>}
      {p && (p.plans ? (
        <Plans plans={p.plans} />
      ) : p.packages ? <Packages k={p.packages} /> : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2" data-testid="prices">
          <PriceCard name="Per event" price={p.perEventPrice} unit="per event" body="Pay only when you create an event. Bought events never expire." />
        </div>
      ))}

      <Section title="What every event includes">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>A live guest gallery behind one QR code, with photos appearing seconds after they are taken</li>
          <li>Wi-Fi camera uploads (up to 4 cameras per laptop) with the McreatiK uploader for Windows and Mac</li>
          <li>A private client portal with full-quality downloads and album selection</li>
          <li>Your studio's name and logo on the gallery</li>
        </ul>
      </Section>

      <Section title="Paying">
        <p>
          Prices are in Indian rupees and are the final amount you pay. Pay by UPI QR from your dashboard and enter the
          UPI transaction ID. Your first payment is added once McreatiK has confirmed it, usually within a few hours;
          after that, what you buy is added at once and McreatiK confirms the payment afterwards.
        </p>
        <p>
          See the <a className="underline underline-offset-4" href="/refunds">refund policy</a> and{' '}
          <a className="underline underline-offset-4" href="/terms">terms</a>. Questions:{' '}
          <a className="underline underline-offset-4" href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>.
        </p>
      </Section>
    </PolicyLayout>
  )
}
