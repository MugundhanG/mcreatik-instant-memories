# McreatiK Instant Memories Uploader

The **McreatiK Instant Memories Uploader** runs on a laptop at the venue. It receives each photo from the camera over Wi-Fi (or from a folder), makes a light, sharp copy, and uploads it to the live gallery. If the internet drops, photos wait safely on the laptop and upload by themselves later.

The current version is **1.0.22**. Connect it with the connection code from the event dashboard. There is no studio sign-in. Freelancers need only the code and the download link.

![How a photo reaches every guest](images/flow-photo-journey.svg)

| | Windows | Mac |
| --- | --- | --- |
| Install | `McreatiK-Instant-Memories-Uploader-Windows.msi` | `McreatiK-Instant-Memories-Uploader-Mac-AppleSilicon.dmg` (M1–M4) or `…-Mac-Intel.dmg` |
| Needs | Nothing else: Java is included | Nothing else: Java is included; macOS 12+ |

One laptop can serve **up to 4 cameras** at the same time (section 7).

## 1. Download and install (once)

In the dashboard, press **Install uploader** in the top bar (on a phone: **Menu → Install uploader**). It shows the Windows and Mac downloads, with this computer's first, and the first-open steps:

![Install uploader in the top bar: Windows and Mac downloads](images/s-install-uploader.webp)

Or use these links:

| Laptop | Download |
| --- | --- |
| Windows | [McreatiK-Instant-Memories-Uploader-Windows.msi](https://github.com/MugundhanG/mcreatik-instant-memories/releases/latest/download/McreatiK-Instant-Memories-Uploader-Windows.msi) |
| Mac with Apple chip (M1–M4) | [McreatiK-Instant-Memories-Uploader-Mac-AppleSilicon.dmg](https://github.com/MugundhanG/mcreatik-instant-memories/releases/latest/download/McreatiK-Instant-Memories-Uploader-Mac-AppleSilicon.dmg) |
| Older Mac (Intel) | [McreatiK-Instant-Memories-Uploader-Mac-Intel.dmg](https://github.com/MugundhanG/mcreatik-instant-memories/releases/latest/download/McreatiK-Instant-Memories-Uploader-Mac-Intel.dmg) |

Not sure which Mac you have? Apple menu → **About This Mac**: "Chip Apple M…" means Apple chip; "Processor Intel" means Intel.

**Windows**
1. Open the `.msi` file. Windows may show "Windows protected your PC" (the app isn't code-signed yet): click **More info → Run anyway**.
2. Click through the installer. **McreatiK Instant Memories Uploader** appears in the Start menu and on the desktop.

**Mac**
1. Open the `.dmg` file and drag **McreatiK Instant Memories Uploader** into **Applications**.
2. Open it from Applications. The first time, macOS says it can't check the app (not code-signed yet): click **Done**, then go to **System Settings → Privacy & Security**, scroll down to McreatiK Instant Memories Uploader and click **Open Anyway**.
3. The app keeps the Mac awake by itself while it runs.

## 2. Start and connect to the event

Start **McreatiK Instant Memories Uploader** from the Start menu (Windows) or Applications (Mac).

The first time, the **Setup** window opens:

![Uploader setup window](images/uploader-setup-empty.webp)

1. **Connection code:** the code is all the app asks for. There is no studio sign-in. Copy the code from the event dashboard (Overview → Cameras & uploaders → **Add camera & get code** → **Copy code**; for a camera you already added, **Get new code**), then press **Paste**.
2. **Folder for photos on this computer:** the default "McreatiK Photos" in your home folder is fine.
3. **How photos arrive:** keep **"Receive photos from the camera over Wi-Fi"** ticked for any camera with FTP transfer (Wi-Fi/FTP upload). Untick it only if your camera software already saves into a folder.
4. Press **Connect**. If something is wrong, the reason appears in red under the form:

![A damaged connection code is explained in red](images/uploader-setup-error.webp)

![Setup with the connection code pasted, ready to connect](images/uploader-setup-filled.webp)

Next time it remembers the event and goes straight to the main window.

**After installing, in short:**

1. **First open:** Windows → **More info → Run anyway**; Mac → **System Settings → Privacy & Security → Open Anyway**.
2. **Get the code:** open the event → **Overview → Cameras & uploaders → Add camera & get code → Copy code**.
3. **Connect:** in the uploader press **Paste**, choose the photo folder, choose **camera Wi-Fi (FTP)** or **folder**, then **Connect**.
4. **Camera Wi-Fi:** type the **Server, Port, User and Password** shown on the event's **Live** page into the camera's FTP settings, then take a test shot and check that it appears.
5. **More cameras:** press **+ Add camera** in the uploader and use the port it shows.
6. **Change to another event:** wait until everything is uploaded (the queue is empty), then **Events → Change event…**, paste the new event's code and press **Connect**. The uploader restarts on the new event (section 4).
7. **Freelancer:** send them the code and the download link. **Get new code** removes their access.

## 3. The main window

![Uploader waiting for the camera](images/uploader-main-waiting.webp)

The menu on the left has five pages: **Live Upload** (the event-day screen), **Gallery** (every photo from this camera for the event), **Events** (the current event and Change event…), **Settings** and **About**.

On **Live Upload**, from top to bottom:

| Part | Meaning |
| --- | --- |
| Event card | The event name, the camera (for example "Camera 1"), the camera model (read from the first photo), the event's date and time, and how long the laptop has been connected. **Change event…** is on the right (section 4) |
| Status card | **Laptop online** (green): photos upload automatically. **Reconnecting** (blue): the internet just dropped. **Offline** (amber): no internet for 2 minutes or more, photos are queued. **Error** (red): something needs you, and the reason is shown. Below: the **Camera** (**Connected** only while the camera has an open Wi-Fi session or sent a photo in the last 3 minutes, otherwise **Not connected** with its last photo), auto upload, last photo, upload speed and the laptop's connection time. The laptop being online never means the camera is connected |
| **Camera Wi-Fi settings** | What to type into the camera: **Server** (this laptop's address), **Port 2121**, a random **User** (like `camk7m2`) and **Password**. They belong to this camera and **stay the same for every event**, so a camera is set up once. **Add camera** gives the new camera its own login. To lock out a camera you no longer trust, use **Settings → New camera login…**: that camera is then refused until you type the new ones (the card says so). The password is hidden until you press the eye. Each value has a **Copy** button, which shows **COPIED** |
| Waiting · Uploading · Uploaded · Already sent · Failed | The queue counts, with a bar: "Uploaded X of Y photos detected" ("Already sent" means McreatiK already had that photo, so it was skipped) |
| Live upload pipeline | Camera → Computer → Upload server → Live gallery. Green = done, blue = working, grey = waiting, red = needs attention |
| Recent photos | The latest photos with a thumbnail, size, time and status. **View all** opens the Gallery page |
| Open folder · Retry failed · **Open live gallery** | Quick actions (Retry failed lights up only when something failed). The photo folder is shown on the left |

The light and dark look are switched with **Light | Dark** at the top right. The app remembers the choice on this computer.

![Dark mode: the same screen, easier on the eyes at night](images/uploader-dark.webp)

Now set up the camera (any camera with FTP transfer works; we have step-by-step examples): [Canon EOS R6 Mark II](/admin/docs/guide-canon) · [Sony α7 IV](/admin/docs/guide-sony).

When the first photo arrives, the **Camera** stage of the pipeline turns green (**Receiving**), and the status card counts the photos received.

![Photos arriving from the camera and uploading](images/uploader-main-uploading.webp)

![All photos uploaded](images/uploader-main-uploaded.webp)

![Recent photos with thumbnails, and the pipeline all green](images/uploader-recent-photos.webp)

## 4. Switching to another event

The uploader remembers its event, even after you close it or install an update. For each new event, connect it to that event's code:

![Change event… is on the right of the event card (also on the Events page)](images/uploader-change-event-button.webp)

1. Wait until everything is uploaded: **Waiting** and **Uploading** are both **0**, so every photo has reached the event you just shot.
2. In the **new** event's dashboard, go to **Overview → Cameras & uploaders**:
   - No camera there yet: type a name, press **Add camera & get code**, then **Copy code**.
   - The camera is already listed (you added it when you created the event): press **Get new code** next to it, then **Copy code**. The dashboard never shows a code again after its pop-up closes, so this is how you get one later.
3. In the uploader, press **Change event…** (on the event card, or on the **Events** page), then **Paste**, then **Switch event**.

![Switch to another event: paste the new code](images/uploader-switch-event.webp)

The uploader restarts by itself and shows the new event's name, with the counters back at 0.

- **The camera needs no change.** The Port, User and Password stay the same, so cameras set up before keep sending to the new event.
- **Each event gets its own folder** inside McreatiK Photos (for example `McreatiK Photos/Kavin & Nila Reception`). If you chose a folder yourself, it's kept.
- **Old photos are never sent to the new event.** The uploader remembers every photo it has already sent.

If photos are still waiting, the uploader asks you to wait first, so no photo from one event can end up in another:

![Photos still waiting: wait until Waiting and Uploading are 0](images/uploader-switch-wait.webp)

If the internet is down, connect the laptop first and let the queue empty. Then change the event.

> **Tip** A renamed event or camera in the dashboard shows in the uploader within a minute. There's no need to restart.

## 5. When the internet drops

The status turns blue (**Reconnecting…**), and after 2 minutes amber (**Offline — photos are safely queued**). The camera can keep sending, and photos wait in the queue on the laptop.

![Offline: photos wait in the queue](images/uploader-main-offline.webp)

When the connection returns, they upload by themselves, oldest first, and guests' phones catch up. There's nothing to press.

![Back online: the queue empties by itself](images/uploader-main-recovered.webp)

**Already sent** counts photos McreatiK already had (for example the camera sent one twice). They're skipped, which is normal. **Failed** photos (rare) are listed in red with the reason; fix it, then press **Retry failed**.

## 6. Keep the laptop ready

**Windows**
- When the firewall asks, click **Allow** for **McreatiK Instant Memories Uploader** on **Private and Public** networks. A new phone hotspot counts as Public.
- Settings → System → Power & battery: **never sleep when plugged in**. Keep it plugged in.

**Mac**
- When macOS asks whether **McreatiK Instant Memories Uploader** may accept incoming network connections, click **Allow**. If you clicked Deny, go to System Settings → Network → Firewall → Options and allow it.
- System Settings → Battery → Options: **prevent automatic sleeping on power adapter when the display is off**. Keep the lid open; a closed lid sleeps the Mac.

**Both**
- The camera and the laptop must be on the **same Wi-Fi or phone hotspot**. iPhone hotspot: turn on **Maximize Compatibility**. Android hotspot: use 2.4 GHz.
- The laptop's address changes with each network (iPhone hotspot usually `172.20.10.x`, Android `192.168.43.x`). Always use the **Server** shown in the window.

## 7. Several cameras on one laptop (up to 4)

One uploader can receive photos from up to **4 cameras at the same time**, for example a main photographer and a candid photographer. Each camera appears in the gallery under its own name, with its own photo count in the dashboard.

![Four cameras on one laptop: each tab shows its port and photos uploaded](images/uploader-cameras.webp)

**Add a camera**
1. In the uploader, press **+ Add camera** (next to the camera tabs at the top).
2. **Name the camera**, for example *Candid - Divya* or *Drone*. The name shows on its tab, in the dashboard, and on its photo folder. Leave it as suggested ("Camera 2") if you like.
3. The new camera is created in the same event straight away, with no code needed. A message shows its **port**:

![Camera 2 is ready: use Port 2122](images/uploader-camera-added.webp)

4. In that camera's FTP settings, use the **same Server** as Camera 1, and that camera's own **Port**, **User** and **Password** (select its tab and read them on the Live Upload page):

| Camera | Port |
| --- | --- |
| Camera 1 | 2121 |
| Camera 2 | 2122 |
| Camera 3 | 2123 |
| Camera 4 | 2124 |

If one of these ports is taken by another program, the uploader picks the next free one and shows it. Always use the port on the camera's tab.

**While shooting**
- Click a camera's tab to see its status, settings, counters, pipeline and photos. The dot on each tab is green when that camera is fine, blue while reconnecting, amber when offline and red when it needs attention.
- The top right shows all cameras together, for example "Live event · 4 uploaders online · 3 of 4 cameras connected".
- Every event has **one folder**, with **a sub-folder for each camera**, named after the camera:

```
McreatiK Photos/
  Meera & Karthik Wedding/
    Main - Karthik/
    Candid - Divya/
```

  Events set up with an older version keep their folders as they were.

**Rename a camera**
Select its tab and press **Rename**. The new name shows here and in the dashboard straight away (you can also rename it in the dashboard). Its folder keeps its name, so nothing moves while you're shooting.

**Pause a camera (private moments)**
Select its tab and press **Pause** (or press **Pause** next to the camera in the dashboard). While a camera is paused:
- photos **still transfer from the camera to the laptop**, but into that camera's **Not uploaded (paused)** folder (inside its photo folder), never into the gallery;
- each photo is decided **when it arrives on the laptop**: one that arrives during the pause is private for good, **even if the laptop was offline or hadn't heard about the pause yet, and even after you resume**;
- photos that arrived before you paused and are still waiting upload normally after you resume;
- the uploader shows **N photos kept private (paused)** with an **Open folder** button, and the tab, status card and dashboard show **Paused** in amber.

Pausing or resuming in the dashboard or in the uploader reaches the other side within about 5 seconds.

![A paused camera: its photos stay on this laptop](images/uploader-paused.webp)

Press **Resume** to go live again: only photos that arrive after resuming are published. Use it for moments that shouldn't go live, such as the bride getting ready. To share some of the paused photos later, upload them from the dashboard (**Photos → Guest gallery**).

**Remove a camera**
Select its tab and press **Remove camera** (Camera 1 can't be removed). It is allowed only when that camera's Waiting and Uploading are 0. Its photos stay in the gallery and in its folder.

**Next event**
**Change event…** moves **all** cameras to the new event. The ports, Users and Passwords stay the same, so no camera needs to be set up again.

> **Note** All cameras share this laptop's Wi-Fi, internet and battery. Keep it plugged in, close to where you shoot, and on a good hotspot. If the laptop sleeps, every camera stops.

Other options: `--headless` (no window, for advanced use), and `--upload-originals` (send full-size files for server-side processing instead of the light copy).

## Updating the uploader

From version 1.0.26 the uploader updates itself:

- It checks for a new version when it opens and once a day. When one is ready, **Update to 1.0.x** appears at the top of the window.
- Click it (or **About → Update to 1.0.x**). Nothing installs until you click, and the button waits until **every photo has uploaded**, so an event is never interrupted.
- **Windows:** the new version downloads, the uploader closes, installs it and opens again by itself in about a minute. The event, cameras and camera logins stay as they are.
- **Mac:** the new version downloads and opens; drag the app into **Applications** (replace the old one) and open it again.
- **About → Check for updates** checks at once.

Version 1.0.25 and older can't update themselves: download the new installer once from your dashboard (**Live** page → **Download uploader**) and install it over the old one.

## 8. Rehearsal before the first paid event

Do this once per laptop, with the real camera, on a test event:

1. The app installs and opens (first-open steps above).
2. The uploader shows **Online** (green).
3. The firewall prompt was allowed.
4. The camera connects: the Camera stage shows **Receiving** and "N received this session".
5. 10 single frames appear in the gallery within seconds.
6. 3 bursts of about 20 frames all arrive.
7. Turn the hotspot's internet off for a minute, shoot 5, then turn it back on: the 5 upload by themselves.
8. Quit the uploader, shoot 5, start it again: nothing is missing.
9. 30 minutes with the display off: the laptop didn't sleep.
10. Note battery use per hour.

Do this rehearsal for every new laptop and every new camera model before a paid event.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Windows protected your PC" / Mac "can't be opened" | The app isn't code-signed yet: Windows → More info → Run anyway; Mac → System Settings → Privacy & Security → Open Anyway. |
| Setup says the code is invalid | Copy the whole code again from the dashboard (it starts with `MCK1.`). Lost it? **New code** on the dashboard. |
| Blue "Reconnecting" or amber "Offline" | No internet on this laptop: check the hotspot's data. Photos are safe in the queue. |
| Red "The camera can't send photos" | The camera receiver couldn't start, usually because another program uses port 2121: close that program, or start the uploader with `--ftp-port 2131` and enter 2131 in the camera. |
| Camera: "cannot connect to FTP server" | Same Wi-Fi? Server address typed exactly as shown? Port 2121? Firewall allowed? |
| "Could not start on port 2121" | Another program uses it: close it, or start the uploader with `--ftp-port 2131` and enter 2131 in the camera. |
| Photos stop after a while | The laptop slept (keep it plugged in and the lid open; the Mac app keeps itself awake), or the camera slept (extend its auto power off). |
| Dashboard shows the camera Offline | The uploader on that laptop is closed or has no internet. |
| It still shows the **old event's name** | The uploader remembers its last event. Press **Change event…** and paste the new event's code (section 4). |
| Red "This uploader was removed from the event" | Someone deleted this uploader in the dashboard. Add a new one there, then **Change event…** with its code. |

More: [Event-day checklist and troubleshooting](/admin/docs/guide-event-day) · [Event-day problem playbook](/admin/docs/guide-event-day-problems).

## Advanced: the command-line version

For Linux, or special setups: install **Java 21** (adoptium.net → Temurin 21), then run `mcreatik-uploader.jar` (sent by McreatiK). On a Mac, start it with `caffeinate -dims java -jar mcreatik-uploader.jar` so the Mac stays awake. Options: `--data-dir`, `--ftp-port`, `--headless` (no window), `--upload-originals`.
