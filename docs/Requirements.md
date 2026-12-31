# Requirements — Personal Note-Taking App

> Status: Decided · Last updated: 2026-06-09

> **Scope note (2026-08-29).** This document records how mitsume got here,
> including the calendar that shipped alongside notes between July and August
> 2026. That calendar is now
> [hitome](https://github.com/MiraiConcepts/hitome), a separate app with its own
> repo, package id, and origin. Calendar entries below — §5.9 and decisions #9
> and #13 — are kept as history, not as a description of what mitsume ships.
>

## 1. Overview

A **personal, single-user note-taking application** that runs on **Android**
(distributed via [Obtainium](https://github.com/ImranR98/Obtainium), outside the
Play Store) and as a **web app**. The app is **local-first and fully offline**,
with **account-based sync** to a **self-hosted backend** so the same notes are
available on both the phone and the web.

There is no public sign-up or multi-tenant login. Because it is personal and
self-hosted, devices authenticate to the backend with a **device pairing token /
secret** rather than a username + password flow.

## 2. Goals

- Capture and organize personal notes quickly, on phone or in the browser.
- Work **fully offline**; never block on a network connection.
- Keep notes (and attachments) in sync across devices via a self-hosted backend.
- Stay simple to install and self-host — no third-party cloud account required.

## 3. Non-Goals

- Multi-user accounts, sharing, or real-time collaboration.
- Public account registration or social login.
- App Store / Play Store distribution (Android ships via Obtainium).
- iOS support (not in scope).

## 4. Target Platforms & Distribution

| Platform | Distribution | Priority |
|----------|--------------|----------|
| Android  | APK via Obtainium tracking a **GitHub Releases** feed | P0 |
| Web      | Hosted web app (desktop + mobile browser)             | P0 |
| iOS      | Not in scope                                           | — |

- **Update channel**: each Android release is published as a **GitHub Release**
  with a versioned APK; Obtainium polls the repo for updates.
- Web is deployed continuously to the self-hosted environment.

## 5. Functional Requirements

### 5.1 Notes & Editing
- **Markdown / rich text** — headings, lists, code blocks, formatting, preview.
- **Checklists / to-dos** — tappable checkbox items inside a note.
- **Images & attachments** — embed photos and files.
- **Voice notes** — record and attach audio.
- **Sketches / drawing** — freehand drawing / handwriting.
- Create, edit, and delete notes.

### 5.2 Organization
- **Folders / notebooks** — hierarchical organization.
- **Tags** — multiple tags per note.
- **Search** — fast full-text search across titles, bodies, and tags.
- **Pin / favorite** — keep important notes at the top.
- **Sort & filter** — sort by date/title; filter by tag/folder.

### 5.3 History & Recovery
- **Trash / soft delete** — deleted notes recoverable for a grace period.
- **Version history** — view and restore previous versions of a note.

### 5.4 Storage & Offline
- **Local-first**: every note and attachment stored on-device.
- **Fully offline**: all reading and editing works with zero connectivity.
- Local store backs full-text search and instant note open.

### 5.5 Sync
- **Account-based cloud sync** against a **self-hosted backend**.
- Devices pair via a **device token / pairing secret** (no login UI, no sign-up).
- Bidirectional: changes on Android appear on web and vice versa, including
  attachments, voice notes, and sketches.
- **The self-hosted server is the system of record / backup** (see §5.8).
- **Conflict handling**: strategy TBD — e.g. last-write-wins per note with a
  conflict copy for divergent edits. *[Decision pending — see §10.]*

### 5.6 Notifications & Reminders
- **Per-note reminders** — set a date/time alarm on a note → local notification.
- **Recurring reminders** — repeat daily/weekly (e.g. journaling prompts).
- **Sync notifications** — notify on sync completion and on sync conflicts.
- Reminders fire **offline** via local OS notifications (no push server needed).

### 5.7 Capture & OS Integration
- **Share-sheet capture** — send text/images from other apps into a new note.
- **Home-screen widget** (Android) — quick view / quick add.
- **Quick-add shortcut** — app shortcut / FAB to jump straight to a new note.
- **Keyboard shortcuts (web)** — new note, search, save.

### 5.8 Backup & Portability
- The **self-hosted backend is the primary backup** — all devices reconcile to it.
- *(Recommended add)* Periodic server-side snapshot/export of the data store so a
  fresh device or server can be restored. *[Decision pending — see §10.]*

## 6. Appearance & Accessibility

- **Dark / light theme** — manual and system-driven.
- **Adjustable font size** — scale text for readability.
- **Accessibility** — screen-reader labels, sufficient contrast, focus order.

## 7. Security & Privacy

- **No app-level lock or at-rest encryption** requested — relies on device-level
  security. *(Flagged: notes sync to and are stored in plaintext on the server;
  acceptable for a private self-hosted box. Revisit if the server is ever exposed
  beyond a trusted network — see §10.)*
- **Sync transport**: HTTPS/TLS required.
- **Device token** stored securely on-device (keystore/secure storage).
- **No analytics / telemetry** — data stays on-device and on the user's server.

## 8. Non-Functional Requirements

- **Offline reliability**: fully functional with zero connectivity.
- **Performance**: instant local search and note open on a mid-range phone.
- **Portability**: notes exportable (Markdown + assets) to avoid lock-in.
- **Self-hostability**: backend simple to deploy (single container/binary).
- **Resilience**: interrupted syncs resume; no data loss on conflict.
- **Battery/storage**: efficient local store; bounded attachment cache.

## 9. Architecture & Technology Stack (Decided)

All major decisions are resolved. The architecture is **CRDT-based, offline-first,
self-hosted** — chosen to satisfy "technically best" + "seamless multi-device
merging." Research basis: As-of 2026-06-09 (see §11 for the verified rationale).

### 9.1 Client — React Native (Expo) + React Native Web
One JS/TS codebase across Android and web. **User-confirmed 2026-06-09.**
- **Why over Flutter:** a notes app's web target is text-heavy; Flutter Web
  (CanvasKit) breaks native text selection and find-in-page by default, while
  React Native Web renders real DOM. The CRDT engine (below) is JavaScript and
  runs natively on both platforms — Flutter would require a Rust bridge.
- **Why over PWA/Capacitor:** weaker home-screen widgets and background reminders.
- Android-only widgets are also *easier* in RN (`react-native-android-widget`,
  JSX UI) than Flutter (`home_widget` + native Jetpack Glance).
- **OTA bonus:** EAS Update ships JS/asset updates to the sideloaded APK without a
  full reinstall.

### 9.2 Sync engine — Yjs (CRDT)
- **Yjs** (MIT, pure-JS, no WASM) — runs cleanly in Hermes on RN's New
  Architecture and on web. Chosen over Automerge (WASM, heavier mobile story);
  Automerge is the fallback only if Git-style note history becomes a headline
  feature.
- Conflict resolution is **conflict-free by construction** — no last-write-wins
  rules or conflict copies needed. Doc shape per note: `Y.Text` (body via
  Tiptap), `Y.Array` (checklists), `Y.Map` (tags/metadata + blob references).
- **Note-data growth risk:** CRDT update logs grow unbounded — plan periodic
  snapshotting/compaction.

### 9.3 Editor — Tiptap (ProseMirror) + Yjs binding
- Headless ProseMirror with first-class Yjs collaboration and mature Markdown
  serialization. State-of-the-art rich-text-CRDT path in 2026.

### 9.4 Sync server (self-hosted) — Hocuspocus (supersedes y-sweet · 2026-07-11)
- **Hocuspocus v4** (`@hocuspocus/server`, MIT, Tiptap team) — Node container
  built from `server/sync/` (`ghcr.io/miraiconcepts/mitsume-sync`), persisting
  whole-document state to a SQLite file on a volume (node:sqlite, no native
  deps). Authless behind the tailnet, same-origin under the host Caddy at
  `/sync/*` (see docs/Deploy.md §Notes backend).
- *Why the change:* the original pick, **y-sweet**, died with Jamsocket
  (founders joined Modal 2025-07; docs site offline, repo frozen at v0.9.1,
  bugfix PRs unanswered). Hocuspocus v4 went stable 2026-05 and is actively
  maintained. Decided 2026-07-11 (decisions log #11).

### 9.5 Blob storage — content-addressed blob directory (supersedes MinIO · 2026-07-11)
- Attachments, images, audio, and sketch files are **never stored in the CRDT**.
- Bytes are hashed (**SHA-256**) and stored as **flat hash-named files** served
  by a Caddy + webdav container built from `server/blobs/`
  (`ghcr.io/miraiconcepts/mitsume-blobs`): `PUT/GET/HEAD/DELETE /blobs/<hash>`, no
  credentials (tailnet + host Caddy = the boundary), immutable Cache-Control
  on existing files. Only the **hash + content-type + size** live in the Yjs doc.
- Pasted canvas images store TWO blobs: the untouched original (future
  view/export) and a downscaled WebP display rendition (≤2048px long edge)
  that the canvas renders.
- Blob deletion is client-refcounted against the doc (bytes removed when the
  last referencing item is deleted); a server-side GC pass is future work.
- *Why the change:* **MinIO** open source was feature-stripped in 2025 and the
  repo archived 2026-04; for single-user content-addressed blobs a plain
  directory behind the web server is simpler and can't be rug-pulled. Decided
  2026-07-11 (decisions log #12).

### 9.6 Local persistence
- **Web:** `y-indexeddb`.
- **Android (RN):** `y-op-sqlite` (op-sqlite) + a `crypto`/`getRandomValues`
  polyfill for Hermes.

### 9.7 Device auth / pairing
- Single-user, so a **static bearer token / pairing secret** issued by the
  server is sufficient — no username/password UI. Token stored in secure
  storage (Android Keystore / web secure storage) and sent over **HTTPS/TLS**
  only. (y-sweet auth + reverse-proxy token check.)

### 9.8 Sketch data format
- Persisted as **vector** (point/path JSON: color, width, stroke id) rather than
  raster — smaller, re-editable, and renders consistently across RN
  (`@shopify/react-native-skia`) and web. Optional raster snapshot for thumbnails.

### 9.9 Backup policy (server-side)
- Live CRDT sync is **not** a backup. Take **periodic snapshots of the y-sweet
  persistence + MinIO buckets** (e.g. nightly `restic`/object-store snapshot) so
  a corrupted/deleted note or a lost server can be restored to a point in time.

### 9.10 Encryption posture
- **Now:** TLS in transit; plaintext at rest on the trusted self-hosted server
  (no app lock / at-rest encryption, per §7).
- **Future trigger:** if the server is ever exposed beyond a trusted network,
  add end-to-end encryption by encrypting Yjs updates client-side before sync
  (server stores ciphertext only). Designed-for but not built now.

### 9.11 Distribution & updates
- Android: arm64 release **APK** (CI builds unsigned via `expo prebuild` +
  Gradle; signed locally with a stable key — see `docs/Release.md`) attached to a
  **GitHub Release**; Obtainium tracks the repo. Ship a single APK (not
  per-arch splits) so Obtainium updates don't break; arm64 only, as the one
  phone it goes to is.
- Web: continuous deploy to the self-hosted environment.

## 10. Decisions Log (all resolved)

| # | Decision | Resolution |
|---|----------|------------|
| 1 | Client framework | **React Native (Expo) + React Native Web** (§9.1) |
| 2 | Self-hosted backend | **y-sweet** sync server + **MinIO** blobs (§9.4–9.5) |
| 3 | Sync conflict resolution | **Yjs CRDT** — conflict-free by construction (§9.2) |
| 4 | Attachment/audio storage | **MinIO**, content-addressed by SHA-256, refs in doc (§9.5) |
| 5 | Device pairing/token | **Static bearer token** over TLS, secure-stored (§9.7) |
| 6 | Server-side backup | **Periodic y-sweet + MinIO snapshots** (§9.9) |
| 7 | Encryption revisit | **TLS now; client-side E2E if server leaves trusted net** (§9.10) |
| 8 | Sketch format | **Vector (point/path JSON)**, optional raster thumb (§9.8) |
| 9 | Calendar (CalDAV) auth · 2026-07-06 | **Server-side credential injection**: clients (web + Android) store no credentials; the host Caddy injects `Authorization` on `/dav/*` → Radicale. Tailnet reachability = access on that origin (accepted; single-user tailnet — consistent with §9.10 posture). Supersedes the §9.7 token model *for the calendar component only*. |
| 10 | Notes V1 surface · 2026-07-11 | **Spatial canvas**: the notes pane is a CanvasBar (one icon per canvas) + an infinite pan/zoom 32px-grid canvas holding pasted images (Yjs item model: id/x/y/w/h/z + blob refs). The item model is view-agnostic — a future toggle will render the same items as **list notes** (the §9.3 Tiptap document editor remains the plan for text notes). Server = source of truth; client = y-indexeddb + IndexedDB blob cache with an offline upload queue. |
| 11 | Sync server · 2026-07-11 | **Hocuspocus v4** replaces the defunct y-sweet (§9.4). Authless behind tailnet at `/sync/*`; SQLite persistence on a volume; images `ghcr.io/miraiconcepts/mitsume-sync` built on `v*` tags. |
| 12 | Blob storage · 2026-07-11 | **Content-addressed blob directory** (Caddy + webdav, `ghcr.io/miraiconcepts/mitsume-blobs`) replaces archived MinIO (§9.5). Same-origin `/blobs/<sha256>`, no client credentials, originals + WebP display renditions, client-refcounted deletion. |
| 13 | Event editor: recurrence, alarms, location · 2026-07-19 | **Recurrence**: preset RRULEs (daily/weekdays/weekly/monthly/yearly + forever/until/count); anything richer is read-only "Custom" and never rewritten (incl. RECURRENCE-ID overrides). **Alarms**: one DISPLAY VALARM per event; the app itself fires them — Android via expo-notifications with exact-alarm permissions (`USE_EXACT_ALARM`), reconciled against CalDAV on every open/foreground (14-day horizon, deterministic ids); web best-effort while a tab is open. Notification tap deep-links `?day=`. **Location**: Photon (photon.komoot.io) search-as-you-type — the app's first third-party call, silently degrading to plain text offline; only the chosen label is stored in `LOCATION`. Self-hosted Photon behind Caddy is the hardening path if fair-use ever bites. **Presentation**: shared form, width-based shells — bottom sheet (<768px, @gorhom/bottom-sheet 5.2.14 exact pin) vs centered dialog; native pickers per platform (@expo/ui Compose dialogs on Android, DOM date/time inputs on web); date-as-title in `BrandColor`. |

| 14 | Midnight-spanning timed events · 2026-08-02 | **The sun means a whole day, nothing else.** A timed event crossing midnight keeps every day it touches (no cutoff — a 06:00 "day start" that collapsed small-hours ends onto the start day was tried in v0.5.2 and dropped in v0.5.3 as a magic constant that also hid in-progress events). Its final day leads with `→ HH:MM` (the end time) instead of the all-day sun; middle days it fully covers still get the sun, since it genuinely owns those. Day coverage is `eventLastMs` (utils/date) — end exclusive at exact midnight — shared by `eventDays` and the month-grid layout so the widget and grid can't drift. |
| 15 | Leaves · 2026-10-03 | **A leaf = one notepad + one canvas**, the unit you add, reorder and delete. Rail on the far left; notepad 40% / canvas 60% (canvas hidden below 768px). Each leaf's notepad is its own Y.Text root (`notepad:<leafId>`), so it needs no seeding; leaves stay in the `'canvases'` root map. Rail order is a fractional `order` per leaf (falls back to `createdAt`), so a move rewrites one leaf. Delete is confirmed and not undoable, removes the leaf's images' bytes when nothing else uses them, and never the last leaf; the first leaf is seeded only when there are none. The pre-leaf single notepad (root `notepad`) was dropped by choice. |
| 16 | Notes and canvas are one · 2026-10-03 | **Every chunk is a card.** A leaf's notes are an ordered list of chunks (text or image); the canvas shows the same chunks as cards (text items carry a nested Y.Text). `---` on its own line splits a chunk, Backspace at its start merges it up, deleting a card deletes its chunk. Notes order lives in a per-leaf root array (`chunks:<leafId>`), independent of canvas position (as AFFiNE's page/edgeless modes). New cards from the notes land below the card of the chunk above. Typing is outside the canvas undo. Pre-chunk images show at the end of the notes; each leaf's old notepad text became its first chunk. Model researched: AFFiNE/BlockSuite, Heptabase, Obsidian Excalidraw, JSON Canvas. |
| 17 | Links · 2026-12-14 | **A note that is only a link is a card for what it leads to**; nothing but the address is stored, so it is still a text chunk. YouTube plays on its card (youtube-nocookie iframe, loaded on play; web only, Android opens it outside). Other pages show title, site and picture, looked up by `mitsume-sync` since a browser can't read other sites; pictures load straight from the site. Links inside a sentence are clickable on cards and open with mod+click in the notes. Card height goes by width alone, so devices that get different previews don't fight over it. |
| 18 | Sections and photos · 2026-12-14 | **The notes are one section until you make a break** (`---` or mod+Enter), and only a break draws a line. `section` on an item says whether it starts one; items from before it was kept go by type (see `sectionStarts`). Deleting what starts a section passes the break on; Backspace right after one, or Delete right before it, removes it. **A section has one photo gallery**, a three-column masonry in the notes (full-width photos pushed the writing away): photos pasted anywhere in the section join it, or start it under the note they were pasted in. Pressing a photo goes to it on the canvas (narrow windows switch halves, with a way back). Backspace on one takes it out of the notes (`hidden`) and keeps the card, which then offers "Show in notes"; deleting the card takes both. New photos land in free space by the gallery's cards and move no other card; the camera moves only if they'd be out of view. A link pasted on a line of its own becomes its own chunk, so a preview, without a break; within a line it stays text. Chips with "Show here" were tried first and dropped the same day. |
| 19 | Select all · 2026-12-14 | **mod+A selects the note you are in, then its section**, never past a break (all of the notes was tried first, and was too much); on an empty line the section at once, and on the canvas every card. Ctrl+A does the same on a Mac, giving up its jump to the line's start. Backspace deletes the selection in one undo step (photos too, since #35), mod+C copies its text. |
| 20 | Pressing a section · 2026-12-14 | **A press on empty space puts the caret in that section**: in the note beside it, or around photos and links in the nearest text below, else above, else on a new line under them, which goes again if left blank. Above a line is the section before it. A press on a photo still selects the photo. |
| 21 | Section buttons · 2026-12-14 | **Copy and delete at a section's top right** while the pointer is over it (or after a tap), on the line above it so they cover nothing, and kept in sight in a long one. The same as mod+A then mod+C or Backspace; a section that is one photo copies the photo, since a clipboard holds no more than one. |
| 22 | Checkboxes in the notes · 2026-12-16 | **A task shows a box to tick in place of its `- [ ]`**, also while you type. The note is still `- [ ]`, so cards, copies (on the web) and older notes are unchanged, but its field shows blanks of the same length there (`showBoxes`), under a Tabler icon: the Markdown never flashes by, and ticking moves nothing. The caret stays out of it, and Backspace right after the box takes it off. A ticked line is crossed out, unless #28's setting says not to. |
| 23 | One backend · 2026-12-16 | **Every mitsume, the development ones too, uses the production notes**, so anything written anywhere is kept; development is for trying out the design. The risk taken: a bug being worked on can reach real notes. Automated tests run where there is no backend. |
| 24 | Attachments · 2026-12-16 | **Camera, Photos and Files buttons on a narrow screen**, no menu; a picture chosen through Files is a photo; on the web any file can also be pasted. A file is kept like a photo (an image item with a `name`), so sections, undo and blob clean-up hold for it too; it is a row in the notes and a card on the canvas, and opens in Android's own app for it, or downloads on the web. 50 MB at most. Photos and files are stored on the phone first and uploaded when the server is reachable. Apps older than this show a file as a blank photo. |
| 25 | Typeface · 2026-12-16 | **Ioskeley Mono, as on the blog**, in place of Satoshi: one weight, Latin, under an open licence, so the file can be in the repository (see `app/assets/fonts/README.md`). |
| 26 | Rail and icons · 2026-12-16 | **The rail is icons only** (28px in 48px buttons, one size on every screen): the open leaf's is amber, with a bar at the rail's edge. **Every icon is Tabler's**; a leaf's stored icon name stays, drawn anew. The + opens 90 of them beside it, not in a dialog, with a search by name or use (`icon-search.ts`). An app older than a leaf's icon shows a book. |
| 27 | Leaf menu · 2026-12-16 | **Pressing the open leaf's icon, or holding any, opens its menu beside it**: change icon, move up or down, delete, which asks in the same spot and says how much goes. No dialogs. **A leaf always opens on its notes**; on a narrow screen only the bottom bar's switch shows its canvas. |
| 28 | Settings · 2026-12-16 | **A gear at the rail's foot opens them in place of the leaf**: size of the notes' text, crossing out ticked items, Markdown export (text only), sync status, and the version, which left the bottom bar. They are kept on each device and not synced, as screens differ. |
| 29 | Sunken page · 2026-12-16 | **The rail and the bottom bar cast a short, soft shadow on the page** (a hard 4px one was tried, and was too much), notes, canvas and settings alike, so it looks set in below them. Section buttons stay below the status bar in a long section, and Android has Copy there too (`expo-clipboard`). |
| 30 | Dark only · 2026-12-16 | **There is one theme, dark**, whatever the device is set to. The light one and a setting to choose were taken out the day the setting was made. |
| 31 | Looking at photos · 2026-12-16 | **Two columns of photos in the notes** (three were too small to make out). **On a narrow screen a press opens one over the whole screen**, to swipe, zoom, copy or delete, instead of switching to the canvas, which was too disruptive. Beside a canvas it goes to the card there, at about 60% of the canvas. |
| 32 | Long notes on the canvas · 2026-12-16 | **A text card stops at a readable height**: one of a slot's width that would pass three slots is made two wide and at most twice as tall as wide, fades out and says how many lines are left, which takes you to the note. It isn't edited in place. Columns and splitting it into cards were the other ideas; a button to split may come. `>` lines show as quotes on cards. |
| 33 | Squared canvas · 2026-12-17 | **The canvas is squared paper**, its lines the grid cards snap to, every fourth one stronger; the notes are plain. The rail and the bar are darker around them, with no shadow: it replaces #29's. (The notes were ruled to match for a day, with all in them a whole number of lines tall, and that was too much.) |
| 34 | Sections on the canvas · 2026-12-17 | **Each section is one card**: its notes, only as tall as their text, over its photos, with no squares of their own (boxes with a name, and cards inside a box, were tried: too much for a note of one word). It is there to find what is far back in the notes: **pressing it goes to the section and lights up all of it, photos too**. Under 50% zoom what is on it is too small to press, so all of it does that, and a phone opens on all sections when there are more than one. A mouse drags it to move the section; a finger holds it first. A section stays arranged (`arrangeCards`) until you put something in it elsewhere yourself; one that grows or is dropped on others shoves them (`makeRoom`). **Tidy** arranges every section, and all of them in even columns, in one undo step; **nothing moves on a canvas where sections overlap, as older ones do, until then**. The auto-fit is around the cards, not the middle, and holds still while all are in view. |
| 35 | Deleting a photo · 2026-12-17 | **Deleting a photo, file or section in the notes deletes it from the canvas too**, with Undo. Until then its card stayed (#18, #19), which looked like a bug once a section was one card. Photos taken out of the notes before still show on the canvas only, with "Show in notes"; they go when their section is deleted. |
| 36 | Dots on the canvas · 2026-12-17 | **The canvas's background is dots, lit amber near its sections**, in place of #33's squared paper; cards still snap to the same grid. Dots move only while you press or drag a card or a section, only around it, and settle by themselves: never for scrolling, zooming or the mouse passing over, and not at all with the device set to reduce motion. |
| 37 | No card over another · 2026-12-17 | **A card dropped or resized over others in its section pushes them out of the way**, the shortest way there is; one Undo puts all of it back. Cards already over each other stay so until one is moved, or Tidy. |
| 38 | Tidy in the leaf's menu · 2026-12-17 | **Tidy is in the leaf's menu, not beside the zoom**, where it was pressed by accident and undid a layout you had made. It leaves the cards of a section be once you have dragged or resized one there (`placed`), and only moves that section as a whole; **Tidy everything** arranges those too. Since 2026-12-28 both fill the window across at 100% and go on downwards, and leave you at 100% at the top left. |
| 39 | Photos on every device · 2026-12-17 | **Every device stores every photo of the notes, its original too**, and attached files up to 10 MB, also those added elsewhere and not looked at yet (`blob-keeper.ts`); so they show from the first frame and can be copied at full quality, offline as well. What was deleted elsewhere goes here too, once in sync for about a minute. The app opens on what the device has without waiting for the server, and **a red strip across the top says when it is offline**, and how much waits to be uploaded. |
| 40 | Archive · 2026-12-17 | **Archive takes the place of Delete**, for a leaf, a section, a photo or any card, and needs no asking first: Undo, or Put back in the archive (above the gear), returns it to where it was. It stays until deleted there for good, which does ask; only then do its photos leave the server. Cards are moved out of their leaf into a root map, so an older app doesn't show them; a leaf is only marked. A blank note or leaf is just deleted. |
| 41 | Copy and Save · 2026-12-17 | **What leaves mitsume is the original**: Save gives the file just as it was added. With a photo or file selected the bar at the foot has Copy, Save and Archive in place of what is for writing, and so has a right-click on it. Browsers let a page copy a PNG and no other picture, so a GIF pastes as a still elsewhere: it says so, with Save at hand, and puts the moving one along as HTML for apps that take that. **Pasted back into mitsume a photo is the same original again** (`copied-image.ts` knows it by its looks, as nothing else survives the clipboard). |
| 42 | Between mitsume and other apps · 2026-12-17 | On the phone **Copy puts the original file on the clipboard, and Share sends it to any app** (`modules/mitsume-files`, a small native module): GIFs move, and nothing is compressed. **Nothing is ever converted**, not a HEIC either, though some apps can't open one. Both leave out where a photo was taken, without touching the picture; of a HEIC that can't be taken out, so it goes along. **Save puts the untouched original in the gallery.** Photos and files shared to mitsume ask for a leaf and go at its end. |
| 43 | Icons in color · 2026-12-17 | **Every icon is Phosphor's duotone**, in place of #26's Tabler, and **each leaf icon has a color of its own** (`leaf-colors.ts`), so leaves are told apart at a glance. A button's is that of what it does, the same wherever that is (Archive is orange in the bar, the rail and the menus). The open leaf has the amber bar beside it, and no longer turns amber itself. The picker shows 90; **searching also finds some 750 more** (`more-icons.ts`), colored by their name, without logos, arrows and the like. |
| 44 | One bar · 2026-12-17 | **The bar at the foot has the same buttons on every screen**, in the same order; a wide one has room for their keys too, and says what a button is when you point at it. On a computer, where they open the same window, there is one button to add photos and files. **The rail goes from top to bottom and the bar is beside it**, in the page's color with a line above it, also under the settings and the archive: a button pressed there goes back to the leaf and does its thing. |
| 45 | A note's width · 2026-12-18 | **A note on the canvas also has a handle on each side**: it changes the width alone, and the height follows the words as you drag. Photos and files keep their shape, so they only have corners. It can't be made narrower than its longest word. A note you gave a width keeps it (`sized`), however long it gets, until you double-click a side or choose Tidy everything: then it is as wide as its longest line, between one slot and two. Toasts are at the bottom right on every page, and look like the zoom control. |
| 46 | Markdown in the notes · 2026-12-18 | **The notes show their Markdown formatted while you type**: headings bold and in the accent, a bar beside a quote, whose `> ` is blank and all but without width so that its lines start alike, bold, italic, code and links, with the signs themselves faint, and those of a heading blank like a quote's. The field's own words are see-through and `NoteLook` draws them over it, letter for letter, as it does the task boxes (#22), so the caret is where it looks to be. That is why a heading is only as large as on the cards while the caret isn't in it; its line is as high either way, so nothing moves. |
| 47 | Still dots · 2026-12-18 | **The canvas's dots are all one faded amber and never move by themselves**, in place of #36's light around the sections and stir around what you drag. |
| 48 | Section buttons stay · 2026-12-18 | **Copy and archive are always there at the end of each section of the notes**, no longer only beside the one you point at. A section with nothing in it has none. |
| 49 | Several links at once · 2026-12-18 | **Pasting only links, one to a line, makes a card of each** (web; blank lines between don't matter), in one Undo. A link's card gets its size before its place, so that they lie side by side, and Tidy everything gives one that came out too wide its own size back. Blank lines around a link aren't shown in its field, and go once you're in it. |
| 50 | Video cards like link cards · 2026-12-18 | **A video's card is a link's card**, as large and laid out alike, with a small dark play button on its picture; playing brings it close enough to watch. One that came twice as wide before shrinks by itself, unless you sized it. The title opens YouTube; beside it you drag the card while it plays. Previews (server) also take the picture in a Wikipedia article's box of facts, and ask Reddit what a post is called. |
| 51 | Logos and large headings · 2026-12-18 | **A link with no picture shows its site's logo** on a blur of its colors: the one the preview server finds (an apple-touch-icon or the largest icon), else the site's /favicon.ico. **A heading stays large while you write in it**: its caret is drawn (`HeadingCaret`) where its letters are, a click or double click there is put right (`useHeadingPress`), and its `#` signs show faintly in the margin of that line. It is small only while part of a selection or where it wouldn't fit on its line. |
| 52 | A real editor on web · 2026-12-18 | **On web a note is typed in a CodeMirror 6 editor** (`src/editor/`, `note-input.web.tsx`) that formats its Markdown from the syntax tree: signs are hidden except on the line the caret is in, headings are large, tasks are boxes. It replaces #46's look drawn over a text field, which is gone. To the notes it is still a field: it is given the note as `value` and says every change with all of the text, so chunks, breaks, sync and the store are as they were, and undo while typing is the editor's own. Android keeps its native field and plain Markdown (only task boxes drawn) until its own step. Plan: `.claude/plans/2026-12-18-codemirror-editor.md`. |
| 53 | Our own editor on Android · 2026-12-19 | **On Android a note in the notes is typed in a text field of our own** (`app/modules/mitsume-editor`, Kotlin; `native-note.tsx`): Android's `EditText`, so the keyboard works as in any app, with the Markdown drawn by spans alone and the text never replaced. Signs are hidden except on the lines the caret is in; headings in three sizes, quotes with a bar, tasks as boxes to tick, lists, bold, italic, code, code blocks, links (pressed to open while the note isn't being written in). The note stays Markdown, byte for byte. Tried first and dropped: the web editor in a web view (typing lagged), Expensify's live-markdown (lines jumped; no hidden signs or heading sizes), Software Mansion's enriched-markdown (rewrites the Markdown, no tasks). A card on the canvas keeps the plain field for now: its height is measured from plain text. |
| 54 | Clips, the rail's foot, wider cards · 2026-12-19 | **A card on the canvas moves by its paper clip alone** (`card-clip.tsx`), on its top edge at the left: picked up, the clip and the card lift, and let go, the card eases onto the grid. Dragging a card anywhere else moves the canvas; a press still selects it. One thing among several in a card gets a clip of its own when selected. Alone in its card, a note's selection is drawn around the whole card. **A note's card widens to its longest line** as you write, from a slot to two (it never narrows by itself; Fit and Tidy do), and headings on cards are in the accent. Cards have more room at their sides and between them. **The rail's foot** holds +, the archive and the settings, always there, in a deeper shade, with a shadow over leaves scrolled under it. **The strip** shows the app's version at its left end and has no tooltips. **A section** can be moved to the end of the notes by a button beside copy and archive; the three are one outlined group, and the line between sections is a faded accent. Blank lines beside a new divider, photo or file go with it. On Android, Backspace after a task's box takes the box off in one step, and the caret keeps room above the keyboard. |
| 55 | Typing rules in the field itself · 2026-12-20 | **On Android, lists and task boxes are the text field's own doing** (`Assist.kt`): `[]` and a space write a box, Enter goes on with a list or ends it. Done by the notes a moment later, as before, typing outran them: at the keyboard's speed a box was not made, or was written into the wrong place. Found by typing on an emulator's own keyboard and reading the note back (`.e2e/android`, local, 24 cases). The field also takes pictures the keyboard pastes, and says how much of its last line is free: a section's buttons go there when they fit, with no row of their own. The clip on a card is as large as its card looks, down to half, and then stands on its edge. Android's navigation has a black band of its own under the rail and the strip. The version is in the settings alone again; the rail's foot is set off by a line, not a shade. A photo in the notes held down is copied. |
| 56 | No toasts, cards on the dots · 2026-12-21 | **Nothing is said in words over the app any more: there are no toasts.** What was copied (a photo, a section's text, a card) is lit for a moment where it is (`flash.ts`, `flash.tsx`), in red when it can't be copied; archiving, adding and what fails say nothing (failures are logged), and what was archived is put back from the archive (on web the undo key still takes the last step back). **A section's box on the canvas has all four edges on the dots** (`section-boxes.ts`): 32 at its sides, and its width and height made up to the next dot; cards placed before line up once their leaf is tidied. **A card's clip is part of it at every zoom**: as large as the card looks, on the same place of its edge (kept larger, it came off the card and lay on those around it). **In the notes on Android** the field does all the scrolling for its caret, in the frame the notes grow in, with room kept under the line (the notes' own glide to a field's edge is stopped); a section's buttons have a row of their own again, with their room kept under a section that has nothing in it yet; the divider pressed again in such a section takes it back. **On a phone the notes stay alive behind the canvas**, so coming back to them is at once and where you were. Supersedes #55's buttons on a note's last line. |
| 57 | No link previews in the notes · 2026-12-21 | **A link in the notes is a link and nothing more**: the card with a page's title and picture (`link-frame.tsx`, removed) is no longer drawn there, nor a video's. A link's preview is the canvas's alone (`link-card.tsx`). A note that is one link is still stepped onto and selected as a whole. Tried and dropped the same day: giving a link on a line of its own in a longer note a note of its own when you leave it, for the sake of a preview there. |
| 58 | Search · 2026-12-21 | **What you type is looked for in every leaf** (`notes/search.ts`, `search-panel.tsx`): the notes' text, links and file names; not photos, not the archive. Every word has to be in the same note, in any order and any case, with no allowance for misspelling; the lines found are listed under their leaf's icon, in the rail's order, the words in the accent colour. Pressing one opens that leaf with the note brought into view and lit. **On a narrow screen** a magnifier at the rail's head, over a line, opens it in a card beside the rail; **on a wide one** it is in the strip, last, with its key, mod+F in place of the browser's own search, and opens over the middle of the window (`search-over.tsx`), where the up and down keys walk the lines and Enter opens the one they are on. All else goes dark behind it, and on web out of focus. Tried and dropped the same day: a bar along the top of every leaf, and a whole screen in the leaf's place. The rail's buttons are 40 wide with one margin of 8 all round. |
| 59 | The canvas on a grid · 2026-12-21 | **A card moves by the bar along its top** (`card-bar.tsx`), in the accent colour, as wide as its card and joined to it, which does not stir; the paper clip is gone. **A card is not sized by hand**: the selection has no handles, a note is as wide as it was made and as tall as its words, made up to the next square of 32, so with the places and widths every card and section is whole squares. A section has 32 over and under its cards and is kept 32 from the one beside it and 48 from the one under it (its bar, 32, and a dot); a card's corners are 8 round (the rest of the app stays at 4). **Sections go side by side before under each other** (`placeBox`, `packed` in `section-boxes.ts`: a block twice as wide as tall), tidied they are packed one gap apart whatever their widths, and none is ever right against another: one set down nearer than the gap moves the other off, the shortest way, gliding, and only once it is set down (tried the same day and dropped: the others making way while it is still in your hand). The one in your hand is over all the others. A box in your hand no longer changes size from frame to frame (lengths were made up to the next dot from the last decimals of a place between squares). **Panning stops at what is on the canvas** (`use-camera.ts`): what fits in the window stays in it whole, what does not can be gone over from end to end and no further, 48 from the edges and clear of the zoom control; a release still glides on and springs a near card into sight, within that, and being sent to a card (shown from the notes, double-clicked) brings it to the middle wherever it is. The canvas waits 8 quiet frames, not 3, for its cards to have said how tall they are before it shows them: they say so in more than one burst. |
| 60 | Pinned leaves, and links among their notes · 2026-12-21 | **A leaf can be pinned** from its menu (Pin / Unpin): the pinned ones stand first in the rail, with a line under them, and the rest below. Moving one from the menu keeps it among its own kind; since 2026-12-28 dragging one over the line pins it, and under it unpins it. Pinning puts it last of the pinned, unpinning first of the others: next to the line either way. Synced (`pinned` on the leaf, `pinLeaf` in the store); archiving a leaf unpins it. **On the canvas a link card stays in the notes' order**, after the note over it, and no longer goes under the section with the photos; a video still does. A section that is already laid out changes when it is next tidied or written in. |
| 61 | Temporal leaves · 2026-12-21 | **A leaf can be made temporal** from its menu (Make temporal / Keep for good; `temporal` on the leaf, synced, holding since when). The rail does not mark it: a dashed outline, a timer badge, the days left at its corner and a dashed line under it were each tried and taken out as too busy at that size. You see it inside, on its sections. **Each of its sections has a number of days**, set in the settings (1, 7 or 30; 7 until set) and, unlike the other settings, the same on every device (root map `prefs`), so that all of them clear the same notes. A section's time starts when the last thing in it was made (a chunk's id says when), when it was last written in (`touched` on the chunk, written at most once an hour), when it was put back from the archive, or when the leaf was made temporal, whichever is latest. It shows a timer and the days left, at the end of its line in the notes and of its bar on the canvas, and **fades as they go**, down to 35% and no further, so that it can still be read. **With no time left it goes to the archive**, whole, to be put back like anything else (`clearOld`): done by any device that has the app open, once the server has said what was written elsewhere and then every hour, never while the server can't be reached (since 2026-12-22: words written on another device could be lost), and not an undo step, under a name its first chunk gives it, so two devices doing so at once archive one thing. A section with nothing written in it is left. No server does it: nothing is cleared while no device is open. |
| 62 | Section titles · 2026-12-22 | **A section can have a title.** Every section starts with a line, the first one too (it had none); pressing the line opens a field at its start, and the line is that much shorter, as under a leaf's icon in the search. Enter or leaving keeps it, Escape does not, an empty one takes it away. Kept as `title` on one chunk of the section (the first when given; `sectionTitles`, `setSectionTitle`), so it syncs and goes to the archive and back with its section; joining a section to the one before drops it. It is on the section's bar on the canvas, before the grip, and the search looks through it. In a temporal leaf it fades with its section. Also 2026-12-22: a section's buttons no longer fade, a blank section has no timer, a faded card on the canvas is not seen through, and the bar's timer and grip are as large as the bar looks at every zoom. |
| 63 | Keys in the notes · 2026-12-22 | **Tab puts a list item under the one above it, Shift+Tab takes it out**, with all that is under it, and numbers follow; outside a list Tab is the browser's. **Enter on an empty item always ends the list.** Right after a typed `---` one Enter is taken as the end of that line. **A `---` in a block of code is code**; the break button there puts one after it. **The undo key takes back a join** (with the card, break and title it had) as long as nothing was written since. **With a section selected** mod+X cuts it (to the archive), and writing lets go of it and goes on at the end of the note you were in, rather than replace a whole section. Enter or Esc in a title puts the caret in its section. **A menu or the search has all keys while open**, Esc closes one thing at a time, and the caret goes back to where it was. A line of Hebrew or Arabic reads from the right. Web only, but for the code blocks and the caret after a join. |
| 64 | Even margins, breaks under photos · 2026-12-28 | **A section's box has the same room all round its cards** (22 at the sides and under them, and as much seen over them under its bar): only its left and top edges are on the dots now. Supersedes #56's four edges on the dots. **The break key (mod+Enter, or `---`) with a photo or file selected puts a break under it**, also between two photos of one gallery (`addBreak`); it no longer shows the photo on the canvas. **Taking away a break or an empty line by a key is a step the undo key takes back**, the title with it. **mod+O adds photos or files.** The archive button has no key beside it. |
| 65 | Undo stays with its leaf · 2026-12-29 | **Each leaf keeps its own undo until the app is reloaded** (`leaf-undo.ts`; web): going to another leaf, the settings or the archive and back loses nothing, and what came from another device meanwhile stays. **With the caret in no note the undo key takes back whatever was done last in the leaf**, writing or a step with the cards, and Shift with it does it again; in a note its own writing still goes first. One leaf's undo never touches another's, nor what was put back from the archive or deleted there for good. Supersedes the rule that undo on the canvas never takes back writing. Writing on a card itself is undoable only while that card is being edited. |

## 11. Summary

### Requirements (resolved via interview)
- **App type**: Personal note-taking (single user).
- **Distribution**: Obtainium (Android APK via GitHub Releases) + web app.
- **Auth**: No public sign-in; device-token pairing for sync.
- **Editing**: Markdown/rich text, checklists, images, voice notes, sketches.
- **Organization**: Folders/notebooks, tags, search, pin/favorite, sort/filter.
- **History**: Trash/soft delete, version history.
- **Storage**: Local-first + self-hosted backend (server is the backup).
- **Offline**: Fully offline.
- **Sync**: Account-based cloud sync to self-hosted backend.
- **Reminders**: Per-note, recurring, plus sync notifications.
- **Capture**: Share-sheet, home-screen widget, quick-add, web keyboard shortcuts.
- **Appearance**: Dark/light theme, adjustable font size, accessibility.
- **Security**: No app lock / at-rest encryption (device-level only); HTTPS sync.

### Decided stack (one line)
**Expo / React Native (+ React Native Web)** client · **Yjs** CRDT ·
**Tiptap** editor · **y-sweet** self-hosted sync server · **MinIO**
content-addressed blob store · local persistence via **y-indexeddb** (web) /
**y-op-sqlite** (Android) · **GitHub Releases → Obtainium** distribution.

> Research basis: live-web verified, As-of 2026-06-09. All chosen components are
> MIT/Apache-2.0 (no source-available/non-compete licensing).
