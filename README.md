# softwaresoft Device Desk

A local, browser-based workspace for a phone repair business.

## Install on a phone

Open the online Device Desk and choose **Install on phone**. On Android, use
Chrome’s **Install app** prompt or browser menu. On iPhone, open the page in
Safari, tap **Share**, choose **Add to Home Screen**, then tap **Add**.
This is a browser-installed web app, not an APK or a phone ZIP download.
Records stay in the browser profile on each device and do not sync between
staff phones or computers.

## Open on Windows

Extract the whole folder, then double-click **Start Device Desk.cmd** or
open **index.html** in a modern browser. No installation is required.

## Features

- Search 20,810 phone catalog entries by model, code or chipset.
- Register devices with an ownership declaration, client signature, agreed amount and deposit.
- Use the Services workspace to start FRP, MDM, iCloud, file transfer, network unlock, IMEI check, diagnostics, backup or software update jobs. Each selection opens the signed job flow with its service type prefilled; custom service descriptions remain available.
- Set a target turnaround in hours for each job. The live service timer shows elapsed and remaining time with a green progress bar, yellow near its deadline and red after it expires.
- Enable up to 10 client progress previews at once in this browser. Each preview shows one job, the device and service reason, and client-facing updates; staff can turn each preview on or off. Staff page-open counts are local only.
- Set an administrator password to lock the staff workspace on this browser. The password is stored as a salted hash.
- View and print service receipts, track status and create invoices for manual WhatsApp sharing.
- Record completed device collections and declined-service returns in the Collection log with their handover dates.
- Set an expected pickup time on a completed outcome for a one-hour browser reminder and an overdue WhatsApp follow-up prompt. Reminder notifications require browser permission; scheduled checks run while Device Desk is open, and WhatsApp opens a prepared message for staff to send.
- Create branded service promo cards for WhatsApp Status: choose from 10 original curated design presets, generate another look, search phone models and 18 brand photo libraries, use licensed Wikimedia Commons photos or upload one, and keep a generated device illustration when no photo matches. Save or share the PNG.
- Share intake and completed receipt PNGs with their full receipt text. On mobile the share sheet can send the image and caption together; on desktop the PNG downloads and WhatsApp opens with the receipt text prepared.
- Add a client rating link to completed service messages by setting the business WhatsApp number. The client selects 20–100% and sends the rating back through WhatsApp. Staff records that reply against the completed receipt in Device Desk.
- Add intake photos and completion photos, and record reasons for unavailable services.
- Create service invoices from jobs, mark invoices paid, print or save as PDF,
  and share invoice messages on WhatsApp.
- View dashboard totals and Apple’s official update resources.
- See the latest public iOS and iPadOS releases on the dashboard and get an in-app alert when a release changes.
- Export and restore a JSON workspace backup from Settings.

## Data and portability

Records are stored in the browser’s local storage. They are specific to
the browser and location used to open the app. Export a backup before moving
the folder, changing browsers or clearing browser data. To move records to
another PC, copy the app folder and restore the backup in Settings.
Backups contain customer information. Store them privately.

Client progress links can use the Supabase project configured in `portal-config.js` after the database and Edge Function are deployed. Staff explicitly enable and share each private view. Only client-facing fields are sent to the portal. Staff records remain in the current browser. Client ratings return to the business WhatsApp chat; staff records the received percentage on the relevant receipt. Pickup reminder data is saved in the current browser; no notification can be delivered while that app is closed, but overdue reminders are checked when it opens again.
It is not suitable for simultaneous staff access to one shared register.
The app does not control connected phones or install firmware.
Apple update links open official resources.

## Activate private client links

When cloud sync is unavailable, **Share client link** offers a progress snapshot. Its link contains the displayed job details and opens on another device without cloud setup. Anyone with the link can read it. Snapshots exclude photos, cannot be revoked, and do not change after sharing. Send a new snapshot for later updates. Live links require the setup below.

On the Windows PC used for setup, double-click `Activate-ClientPortal.cmd` in the app folder. Complete the Supabase sign-in in your browser and enter its verification code into the setup window. Keep the window open until setup finishes. It applies the private database migration, sets a random staff key and deploys the function. The official Supabase CLI is expected in the adjacent `supabase-cli` folder, or can be supplied to `Activate-ClientPortal.ps1` with `-SupabaseCli`. After successful setup, the script copies the staff key to the clipboard. Paste it into Device Desk Settings under Client progress links and save. The key is protected with Windows user encryption on the setup PC.

Alternatively, use the dashboard steps below.

1. In the Supabase SQL Editor, run `supabase/migrations/20261229000000_client_portals.sql` in the Device Desk project. This creates the private table and restricted database functions.
2. Deploy `supabase/functions/client-portal` to the same project with JWT verification disabled as specified in `supabase/config.toml`. The function checks the private link token for reads and a staff sync key for writes.
3. Set a random staff sync key of at least 32 characters as the Edge Function secret `PORTAL_ADMIN_KEY`. Keep it private. Enter the same key in Device Desk Settings under Client progress links on each staff browser.
4. Enable a job’s client view, then select Share client link and open the registered client’s WhatsApp chat. The link opens that job’s live page. Staff can turn it off. The database enforces 10 enabled views across the project.

The publishable key in `portal-config.js` is intended for browser use. Never put a Supabase service-role key or the staff sync key in the repository. Staff sync keys are stored in the current browser and should only be used on trusted staff devices. A private link grants access to its job to anyone who has the link.

## Apple firmware updates

The GitHub Actions workflow refreshes `firmware-feed.json` from Apple's
current public release page and the signed IPSW.me firmware catalog every six
hours, including when every local PC is off.
Device Desk fetches that cloud feed when it opens and checks again every
15 minutes while open. A new release stays marked in the dashboard and Update
resources view until it is marked as seen. The notice identifies public
release versions; it does not install firmware or replace Apple's update tools.

Automatic WhatsApp notices are supported by the same cloud workflow. To enable
them, add `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and
`WHATSAPP_RECIPIENT` as repository secrets. Add `WHATSAPP_TEMPLATE_NAME` as a
repository variable. The approved template must accept one text parameter in its body.
Optional variables are `WHATSAPP_TEMPLATE_LANGUAGE` (defaults to `en_US`) and
`WHATSAPP_GRAPH_VERSION` (defaults to `v27.0`). The app itself never stores or
exposes the WhatsApp token.

## Catalog sources

The bundled catalog is a snapshot and can contain incomplete or regional
variant information. Sources include the GSMArena Phone Dataset on Kaggle,
bytecharts/device_specs_gsmarena, bsthen/device-models,
unitycoder/AndroidDeviceList and Google Play supported devices.
See the links below and Samsung-data-LICENSE.txt.

- https://www.kaggle.com/datasets/arwinneil/gsmarena-phone-dataset
- https://github.com/bytecharts/device_specs_gsmarena
- https://github.com/bsthen/device-models
- https://github.com/unitycoder/AndroidDeviceList
- https://storage.googleapis.com/play_public/supported_devices.html
