# McreatiK admin SOP

This is the standard operating procedure for the **McreatiK super admin**: the person who signs studios up, approves payments, keeps galleries healthy and handles guest requests. Studios, couples and guests each have their own SOP in this section. Hand them those pages, not this one.

![How a photo reaches every guest: camera, laptop uploader, McreatiK, guests and the couple](images/flow-photo-journey.svg)

## At a glance

| Task | Where | How often |
| --- | --- | --- |
| Add a studio and send its login | Studios → Add studio | Each new studio |
| Approve a UPI payment | Pricing & payments → Payments to check | Same day |
| Change a studio's plan or events | Studios → open the studio → Give / take events | When agreed |
| Turn a gallery off or on | Event → Settings → Gallery access | On request |
| Remove a photo after a request | Event → Photos → More → Delete | Within 3 working days |
| Reset a studio's password | Studios → open the studio → Reset password | On request |
| Update the server | Deployment page (`deploy.sh`) | After each backend change |
| Server down on an event day | Section 10 below | When a studio calls |

> **Note** Every screenshot in this section comes from a demo studio ("Lens & Light Studio") with generated sample photos. No client photos are used anywhere in these docs.

## 1. Sign in

1. Open **im.mcreatik.com/admin**.
2. Enter the McreatiK email and password and press **Sign in**.

![Staff sign-in page](images/s-login.webp)

As the super admin you see extra menu items that studios never see: **Studios**, **Pricing & payments**, the full **Docs** (studios get **Guides**: only the pages tagged "Studios" in the sidebar), and the events of *every* studio.

## 2. See every event

**Events** lists all events of all studios. Each card shows the studio name in gold, the date, the status and the photo count. As McreatiK you also get a **Studio** filter next to the studio's own Sort and filters.

![Events list as McreatiK, showing events of every studio](images/a-events.webp)

| Status | What guests see | When to use it |
| --- | --- | --- |
| Draft | Nothing (404) | Setting up, not ready |
| Upcoming | The gallery opens; it says photos will appear | Before the event |
| Live | Photos stream in | During the event (turns on by itself with the first camera photo) |
| Completed | The gallery stays; no "live" badge | After the event |
| Archived | Hidden from guests; uploads stop | Finished and closed |

## 3. Add a studio

Most studios now sign up themselves at **im.mcreatik.com/admin/signup** with an email code. Each one starts with **one free trial event** (5 GB, open 14 days from the event date, no Find my photos; uploads stop at 5 GB plus 10%; taking a plan lifts all three), and you get an email "[New studio] name" with their email, WhatsApp number and city: call or message them the same day. Their first payment is held until you approve it (4.1), like any new studio. Signup codes: 10 minutes, 5 tries, one per minute and 5 an hour per email. A studio name can sign up once per city ("STUDIO_EXISTS"); for a real second studio of the same name, create its login yourself below.

To create a login for a studio yourself:

1. Go to **Studios** and press **Add studio**.
2. Fill in **Studio name** (shown on their dashboard) and **Login email**.
3. Optional: **WhatsApp number**. It is only used to open the chat for you; it is not saved.
4. Choose the **Plan**: Starter, Pro, Studio or Unlimited. It can be changed any time.
5. Keep the generated **Temporary password**, or press **New** for another.
6. Press **Create studio login**.

![Add a studio form with name, email, plan and temporary password](images/a-add-studio.webp)

7. Send the login with the **WhatsApp** or **Open in mail app** button that appears. **The password is shown only now.**
8. The studio must choose its own password at first login, so the temporary one stops working after that.

> **Tip** Before sending the login, agree the plan and price on a call. Lead every pricing conversation to a 10-minute demo.

## 4. Manage studios, plans and payments

The **Studios** page has one row for each studio. Press a row to open it: you see its plan, usage, events, photos and storage, and the buttons **Edit branding**, **Reset password**, **Disable** or **Enable**, and **Delete**. Payments to check and all prices are on the separate **Pricing & payments** page in the menu.

### 4.1 Approve a payment

Studios buy extra events from their Events page (see the Studio SOP) by UPI QR.

Payments arrive in **Pricing & payments → Payments to check** with the amount and the **UTR** (UPI transaction ID). For a studio with an earlier confirmed payment, what it bought is usable at once and you only confirm the money arrived. A **new studio's** payments are held (marked *New studio · waiting, nothing added yet*, and you get an email): nothing is added until you press **Received**, so a made-up UTR buys nothing. **Not received** on a held payment takes nothing back. Check held payments quickly: the studio is waiting.

1. Open your bank or UPI app and find a credit with **the same UTR and amount**.
2. Found it → press **Received**. The events are added to the studio straight away.
3. Not found after a reasonable wait → press **Not received**. No events are added; message the studio to sort it out.

> **Warning** Never approve on a screenshot alone. Match the UTR and the amount in your bank app.

### 4.2 Plans and events

Open a studio on the **Studios** page to see its events, photos and storage.

- **Plan:** Starter, Pro or Studio (the monthly storage plans sold now) or Unlimited. Older studios may still show Per event or a monthly pack until they move.
- **Paid until:** moving a studio onto a plan counts as its first month paid. If they paid outside the app, set the date by hand. A plan whose date has passed shows **ended**: uploads and new events stop, galleries go offline 15 days after, and photos are deleted 30 days after (the studio gets an email at each step).
- **Extra GB:** beside a storage plan, add GB to that studio's plan (for example a goodwill top-up). It is added to whichever plan they are on.
- **Storage:** the studio sees its used storage of the plan on its Events page. It frees space by deleting a finished event's photos itself. Your own and Unlimited studios have no storage limits.
- **Edit branding:** fix the studio's name, Instagram or logo size if they need help.
- **McreatiK's own branding:** edit it from **Account**, or from the McreatiK row on the Studios page. Fields left empty keep the built-in McreatiK design. On the guest cover, the McreatiK logo sits without a card; a studio's logo sits on a light card.
- **Reset password:** creates a new temporary password to send them.
- **Disable:** blocks the studio's login. Their galleries keep working for guests and couples. To remove a studio for good, use **Delete** (see the end of this page).

### 4.3 Payment settings and prices

On the **Pricing & payments** page, **Monthly plans** sets each plan's price a month and storage (Starter ₹999 / 200 GB, Pro ₹1,999 / 500 GB, Studio ₹3,499 / 1 TB by default; a year is charged as 10 months). Studios and the public pricing page see the change at once.

Under **Payments & prices**, set your **UPI ID**, the **name shown in the UPI app**, the **Find my photos** prices (Main and Quick), and the older prices still used by studios on a pack until they move: Main and Quick single events, the four monthly packs and each pack's extra-event price (a Main pack's covers Quick events too), the upgrade price, after how many guests a Quick event is offered the upgrade, the storage price per GB per month, the GB included with live events, the client gallery setup price and how many months a gallery stays open, Find my photos one by one (Main and Quick) and what Find my photos adds to each pack a month (Main 2 ₹500, Main 4 ₹1,000, Quick 2 ₹500, Quick 4 ₹1,000 by default; studios see the pack's total). Studios see the prices in Buy events, the new-event form and the public pricing page. Press **Save**.

### 4.4 Face search usage (what AWS really costs)

The **Face search usage** page (McreatiK only) shows, per event, what Find my photos used on AWS: **photos scanned**, **faces stored** and **guest searches** (selfie searches plus automatic updates), counted as AWS bills them, from 25 November 2026. Pick **This month**, **Last month** or **Last 90 days**.

- **Skipped (no face):** before a photo goes to AWS, a small face check on our own server looks at it. Photos with no face (decor, rings, food, hands) are never sent, so AWS never bills them; the page shows how many were skipped and the money **saved by skipping**. The check leans towards sending: when it is unsure, the photo goes to AWS. Hidden photos are not sent either, until the studio shows them again.

- It turns the counts into an **estimated cost** with AWS's list prices (Mumbai: US$0.00125 per photo or search, US$0.000012 per face a month, ₹90 per US$, 18% GST; change them on the page to match your bill).
- **Averages per Main and per Quick event** sit next to what studios pay for face search (one by one, and a pack's share per event), with the difference, so you can see whether an event made or lost money.
- Events a studio did not pay for (**Paid: no**) are your free trials.
- The **AWS bill** (Billing and Cost Management in the AWS console) is the real figure; use this page to see which events and studios drove it.

## 5. Create an event for a studio

Studios normally create their own events. To create one for them:

1. **Events → New event**.
2. Choose the **Studio** at the top. "McreatiK (my own event)" is for McreatiK Studios' own shoots.
3. Enter the name, date and status, then **Create event**.

![New event as McreatiK, with the studio selector](images/a-new-event.webp)

## 6. Turn a gallery off or on

Use this when a couple asks to stop guest access, when a studio hasn't paid, or for any privacy concern.

1. Open the event → **Settings**.
2. Under **Gallery access (McreatiK only)**:
   - **Live gallery (guests):** off means the QR link shows "This gallery is currently unavailable".
   - **Client gallery (couple's login):** off means the couple can't log in.

![Event settings with the McreatiK-only gallery access switches](images/a-event-settings-full.webp)

This is what guests then see:

![Guest view when the gallery is switched off](images/g-unavailable.webp)

## 7. Handle a photo removal request

Guests ask with **Request removal** in the photo viewer, or by email to connect@mcreatik.com. The email includes the gallery and the photo.

1. Reply the same day to confirm you received it.
2. Open the event → **Photos** and find the photo (the email names the file; use the filters).
3. Fastest: **Hide** it. It disappears from every open phone at once.
4. If the person wants it gone for good: **More → Delete**.
5. Tell the studio, and reply to the person. The promise is **within 3 working days**.

![A photo tile's More menu with Download, Make cover and Delete](images/s-photo-more.webp)

## 8. Event-day support

Have this ready on any event day:

- Your phone with WhatsApp (+91 99527 58545) and email.
- These docs open: [Event-day checklist and troubleshooting](/admin/docs/guide-event-day) and the studio's [Event-day problem playbook](/admin/docs/guide-event-day-problems) (read it once, so you know what the studio has been told to do).
- The event dashboard open on **Overview** to watch **cameras connected** and the latest photo.

![Event overview: photo counts, cameras online, QR code](images/s-overview.webp)

| The studio says | Check first | Guide |
| --- | --- | --- |
| "The camera won't connect" | Same Wi-Fi? Address and port 2121 typed exactly? Firewall allowed? | [Canon](/admin/docs/guide-canon) · [Sony](/admin/docs/guide-sony) |
| "Photos stopped" | Uploader amber (no internet) or the laptop slept | [Uploader](/admin/docs/guide-uploader) |
| "Guests can't open it" | Event status not Draft or Archived; gallery access on | Section 6 |
| "Wrong photo is showing" | Hide it from the Photos tab | Section 7 |

> **Warning** Never update the server during a live event. A deploy no longer takes the gallery offline (see [Deployment](/admin/docs/deployment)), but guests' live streams reconnect and a ZIP download in progress has to be restarted.

## 9. Keep the service healthy

| Check | When | How |
| --- | --- | --- |
| Pending payments | Daily | Pricing & payments → Payments to check |
| Server update after code changes | When a backend PR is merged | [Deployment](/admin/docs/deployment) |
| Rollback if an update breaks | Immediately | `deploy/oracle/rollback.sh` (see Deployment) |
| Security and findings | Monthly | [Findings and next actions](/admin/docs/findings) |
| Answers to customer questions | When a feature changes | [Instant Memories Q&A](/admin/docs/qa-how-to-use) |

### Releasing a change

1. Merge the work into `beta`; wait for the green CI check and the `:beta` image.
2. Deploy beta on VM #2 and open `beta.live.mcreatik.com` (look for the amber BETA badge).
3. Test the change: sign in, create an event, copy a connection code (its server must be `api.beta…`), upload a photo, open the guest gallery on a phone, send a password reset (subject starts with `[BETA]`).
4. Only when everything works, merge `beta` into `main`; wait for the `:latest` image and the live web deploy.
5. Deploy production on VM #1, check `https://im-api.mcreatik.com/actuator/health` and `im.mcreatik.com`. If anything is wrong, run `deploy/oracle/rollback.sh`.
6. Not during a live event. Details: [Deployment](/admin/docs/deployment).

## 10. Server-down runbook (event day)

Use this when a studio says the uploader shows **Reconnecting** or **Offline** although their laptop has internet, or guests can't open the gallery. What the studio sees and what they were told to do is in the [Event-day problem playbook](/admin/docs/guide-event-day-problems) (card 14): keep shooting, because every photo waits in a queue on the laptop and uploads by itself once the server is back.

> **Warning** Never print, paste or screenshot `gallery.env` or any secret while you fix this. Check one value's presence with `grep -c '^NAME=' ~/mcreatik-gallery/gallery.env`.

**1. Is it really the server?** (1 minute)

1. Open `https://im-api.mcreatik.com/actuator/health` in a browser. The page must show `UP`. If UptimeRobot (see [Deployment](/admin/docs/deployment)) already alerted you, the monitors tell you which one failed: the health keyword, `im.mcreatik.com`, or the gallery link.
2. `im.mcreatik.com` (the website) loads but the health URL doesn't: the backend is the problem. Steps 2 to 5.
3. `im.mcreatik.com` doesn't load either: check Cloudflare (the web app is built and served there; see Deployment, "Deploying the web app").

**2. Look on the VM.** Connect with `ssh mcreatik-im`, then:

```bash
docker ps                                  # which slot is running: mcreatik-gallery-blue or -green
systemctl status caddy                     # is the proxy up?
docker logs --tail 100 mcreatik-gallery-blue    # or -green: whichever docker ps shows
```

- No `mcreatik-gallery-…` container is running: it stopped or was never started. Go to step 3.
- A container is running but the health check isn't `UP`: read the log lines for the error (database unreachable, out of memory, startup still in progress). On the 1 GB server Java can take several minutes to start.
- Caddy is not running: `sudo systemctl restart caddy`. To check its config first: `sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy`.

**3. Restart.** The container was started with `--restart unless-stopped`. Restart the live slot:

```bash
docker restart mcreatik-gallery-blue       # or -green
curl -fsS http://127.0.0.1:8081/actuator/health   # blue; use 8082 for green. Wait for "UP"
```

> **Note** `docker restart` is plain Docker. It is not a script in the repo and isn't described in the Deployment page, so use it only to bring the *same* version back. If a restart fails, don't keep restarting: go to step 4.

**4. Roll back if the last deploy is the cause.** From `~/mcreatik-instant-memories`:

```bash
GALLERY_MEMORY=900m GALLERY_CPUS=1 deploy/oracle/rollback.sh
```

It starts the image that was live before the last deploy (`:previous`) in the idle slot, switches to it once healthy, and tags the bad one `:failed`. To go back further, run `deploy.sh` with `IMAGE=ghcr.io/mugundhang/mcreatik-instant-memories-backend:sha-<commit>` (see Deployment). The scripts never stop the live version until the new one is healthy, so a failed attempt leaves things as they were.

**5. If the database is the problem.** The backend reads its database from `gallery.env` (Supabase). The nightly `backup.sh` dumps are in `~/mcreatik-gallery/backups/`. The restore steps are in Deployment, "Backups". Photos are in Cloudflare R2, not in the dump.

**6. What to tell the studio** (copy, WhatsApp):

> "We're aware the gallery server isn't responding and are fixing it now. Please keep shooting. Your photos are safe: they're saved on your laptop and will upload by themselves, oldest first, as soon as we're back. Keep the uploader open and the laptop plugged in, and don't change the event or press Get new code. I'll message you the moment it's fixed."

Then: tell them when it is back, check their camera shows **Online** in the dashboard, and that **N waiting on laptop** is falling. Don't promise a time or an uptime figure.

**7. Afterwards.** Note what happened and the time it started and ended, and add it to [Findings and next actions](/admin/docs/findings) if it needs a lasting fix. Don't deploy again until the event is over.

## Deleting a studio, and event deletion

- **Studios → open the studio → Delete** removes a studio for good: its login, every event with its photos and galleries, its logo and its payment history. You type the studio's name to confirm. To only stop a studio logging in, use **Disable**.
- **Studios cannot delete events** or change an event's name or date after creating it. They can delete photos. Only McreatiK can delete an event (**Settings → Delete event now**) or correct its name or date.
- **Package and event counts:** change the package and the Main / Quick / Client counts, then press **Save changes**. Nothing changes for the studio until you save. Picking a pack shows its events per month.
- **Photos and event records:** the daily job deletes a gallery's photos 30 days after it closes. The event stays as a record (archived), with its payments and charges. Only McreatiK deletes events.
