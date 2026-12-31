# Event-day checklist and troubleshooting

Use this on the day. Print it, or keep it open on a phone. It works for the studio and for McreatiK support.

**Something went wrong?** Open the [Event-day problem playbook](/admin/docs/guide-event-day-problems): a 60-second "camera, laptop, internet or server?" check, and a fix card for each common problem.

## The day before

- [ ] The event exists, its status is **Upcoming**, and the date is right.
- [ ] One **uploader per camera** has been added, and each laptop shows **this** event's name. If it shows an old event, press **Change event…** and paste this event's code.
- [ ] Several cameras on one laptop: each camera is added (**+ Add camera**, with its name) and set to the **Port** on its tab.
- [ ] Private moments (getting ready): **Pause** that camera, and **Resume** when it's time to go live again.
- [ ] Every camera has been tested at home with a few shots (any camera with FTP transfer; examples: [Canon](/admin/docs/guide-canon) · [Sony](/admin/docs/guide-sony)).
- [ ] The event card is printed and in your studio board, and the table cards are printed (Overview → QR code → **Event & table cards**).
- [ ] Laptops and phone hotspot are charged; chargers, a power bank and spare camera batteries are packed.
- [ ] The hotspot phone has enough mobile data. Allow about **1 MB per photo**, so 1,500 photos ≈ 1.5 GB.
- [ ] Face-search events: **Find my photos** is switched on in **Settings → Face search**, and **Faces indexed** rises after the test shot. Put "Find your photos with a selfie" on the board. If **Private gallery** is on, the board must say a selfie is needed to see any photos.
- [ ] The couple's login is created, or planned for after the event. They see only the Client gallery, so it stays empty until you upload finals.

## At the venue (30 minutes before guests)

1. **Hotspot on.** iPhone: Maximize Compatibility. Android: 2.4 GHz. Turn off "turn off hotspot automatically", and keep the phone charging.
2. **Laptop:** join the hotspot, plug in the charger, start McreatiK Instant Memories Uploader. Check it shows green **Online** and this event's name and **today's date** (an amber "earlier event" note means the laptop is still connected to another event: press **Change event…**).
3. **Camera Wi-Fi (recommended, Windows):** in the uploader press **Use Camera Wi-Fi from this laptop** once. The laptop makes its own Wi-Fi for the camera and its Server is **always 192.168.137.1**, so a hotspot restart can't cut the camera off. Set the camera up with it once; it stays the same for every event. Without it, make sure the Server in the uploader matches the one in the camera.
4. **Camera:** turn Wi-Fi/FTP on and take one test shot. The uploader should show **1 received this session**, and the pipeline turns green.
5. **Phone:** scan the event card's QR code. The test photo should be in the gallery.
6. **Hide the test shot** on the Photos tab if you don't want guests to see it.
7. **Posters out:** entrance, stage side, food area.

![Event overview: both cameras online](images/s-overview.webp)

## During the event

| Every | Check |
| --- | --- |
| 15 minutes | The uploader is still green, and **Waiting** isn't growing |
| 30 minutes | The dashboard shows all cameras **Online**, and the latest photo is recent |
| Battery change | The camera rejoins Wi-Fi by itself; take a test shot |

- Something shouldn't be shown → **Photos → Guest gallery → Hide** (it disappears from every phone at once).
- A guest asks to remove a photo → their email names the file (for example IMG_1234.JPG). Type it in **Search file name** on Photos and hide it.
- A freelancer or second shooter is helping → add a camera for them, and WhatsApp them the code and the uploader download link. After the event, press **Get new code** to end their access.
- Never update the server during an event.

## After the event

- [ ] Set the status to **Completed**.
- [ ] Upload your edited, full-quality finals to the **Client gallery** tab (Photos). Only the couple sees them.
- [ ] Sort into categories, and create or send the couple's login.
- [ ] Check the **Guests** tab for **HD photo requests**. Reply on WhatsApp or email, then tick **Done**.
- [ ] Look at the **Guests** tab and note the numbers for your marketing.

## Troubleshooting: find the symptom

Quick fixes are below. For the step-by-step version, with what to do if a fix doesn't work, use the [Event-day problem playbook](/admin/docs/guide-event-day-problems).

### The camera won't connect

![Uploader waiting: compare the Server, Port, User and Password with the camera](images/uploader-main-waiting.webp)

1. Is the camera on the **same Wi-Fi/hotspot** as the laptop? Guest Wi-Fi often blocks devices from talking to each other, so use the phone hotspot.
2. Does the address in the camera exactly match the **Server** in the uploader? It changes when the laptop joins another network.
3. Port **2121**, the **User** and **Password** exactly as shown, plain FTP (Sony: Secure Protocol **Off**).
4. Laptop firewall: allow Java (Windows: Private **and** Public; Mac: allow incoming connections for java).
5. Toggle **Passive mode** in the camera.
6. Still stuck: restart the uploader, then turn the camera's Wi-Fi off and on.

### Photos reach the laptop but not the gallery

![Offline: the internet is down, photos wait in the queue](images/uploader-main-offline.webp)

The uploader is amber (**Offline**), so this laptop has no internet. Check the hotspot's mobile data and signal. Photos are safe in the queue and upload by themselves when it's back.

### Photos stopped arriving

- The **camera slept**: disable or extend auto power off.
- The **laptop slept**: keep it plugged in, set "never sleep" (Windows), keep the lid open (Mac).
- Out of **range**: move the laptop or hotspot closer to where you shoot.

### Guests can't open the gallery

| They see | Cause | Fix |
| --- | --- | --- |
| "This gallery isn't available" | Wrong or incomplete link, or the event is Draft or Archived | Scan the event card again; set the status to Upcoming or Live |
| "This gallery is currently unavailable" | McreatiK switched the gallery off | McreatiK: Event → Settings → Gallery access |
| The page opens but there are no photos | No photos uploaded yet, or all are hidden | Check the Photos tab |
| Download doesn't save | Opened inside Instagram or WhatsApp | Open in Safari or Chrome (the gallery shows an **Open in Chrome** button, or **⋯ → Open in browser** on iPhone); on iPhone, press and hold the photo → Save image as a last resort |

### The dashboard shows a camera Offline

The uploader for that camera is closed, the laptop is asleep, or it has no internet. Open the laptop and check the uploader window.

## Who to call

| Problem | Who |
| --- | --- |
| Camera settings, laptop, hotspot | The studio's camera operator, using these guides |
| Login, gallery access, payments, anything else | McreatiK: WhatsApp +91 99527 58545 · connect@mcreatik.com |
