# mitsume

Personal, single-user, local-first notes app. Expo SDK 56 / RN 0.85 (+ RN Web)
client; self-hosted backend (Hocuspocus for doc sync + a content-addressed blob
store for pasted images). Targets web + Android (Obtainium) — no iOS.

The unit of content is a **leaf**: notes (left) and an image canvas (right)
that are two views of the same **chunks**. Every chunk is a card: a text
chunk is a text card, an image chunk an image card. Typing `---` on its own
line splits a chunk and starts a section; Backspace at a chunk's start merges
it up. The notes are one section until a break; a section's photos share one
masonry gallery. Every section starts with a line; pressing it gives the section
a title, written there and shown on its bar on the canvas (`section-head.tsx`,
`title` on a chunk of the section). On the canvas each section is drawn as one card around its
own (`section-boxes.ts`); pressing it goes to it in the notes. A card moves
by the bar along its top alone (`card-bar.tsx`); a drag anywhere else moves the
canvas. Moving a card never changes the notes order (a separate per-leaf root array,
`chunks:<leafId>`).

The **rail** on the far left switches and reorders (mouse drag, web only)
leaves; pressing the open one, or right-click / Android long-press on any,
opens its menu: change icon, pin, make temporal, move, tidy, archive (never the last one).
Pinned leaves come first, over a line; dragging one over it pins it, under it
unpins it. The menu's move keeps to its own kind.
A leaf made temporal there has its sections fade and, after the
days set in the settings (synced, root map `prefs`), go to the archive
(`timeLeft`, `clearOld` in the store; any open device does it). A leaf
always opens on its notes. At the rail's foot, under a line and always there,
are + (a new leaf, by the icon picker), the archive and the settings
(`app/src/settings/`), kept per device, not synced.

The **strip** along the bottom (`shortcut-bar.tsx`) adds photos, files, a
tick box or a divider to the note you are in. (`offline-strip.tsx` is
something else: the notice at the top.)

**Search** (`notes/search.ts`, `search-panel.tsx`) looks through every leaf's
text and file names. A narrow screen opens it from a magnifier at the rail's
head, in a card beside the rail; a wide one from the strip or mod+F, over the
middle of the window (`search-over.tsx`).

Nothing is deleted outright: cards and leaves go to the **archive**, to put
back or delete for good there. Archived cards are plain JSON in the root map
`archive`; an archived leaf is only marked. Every device stores every photo,
originals too (`keep-blobs.ts`).

In code the canvas half keeps `canvas`/`item` names; the doc's root map is
still `'canvases'` for data compatibility.

The calendar that used to live here is now
[hitome](https://github.com/MiraiConcepts/hitome), with its own package id,
image, and origin. Nothing here talks CalDAV.

## Layout

- `app/` — the Expo client (all product code; has its own CLAUDE.md).
- `docs/` — `Requirements.md` (spec + decisions log, covers both apps' history),
  `Deploy.md` (web + same-origin Caddy + notes backend), `Release.md` (Android
  APK pipeline).
- `server/` — notes backend: `sync/` (Hocuspocus v4 + SQLite, Node) and
  `blobs/` (Caddy + webdav, SHA-256-named files); merge-ready `compose.yml`
  for the host stack (see its README).
- `tooling/` — `dev-proxy/` (dockerized same-origin Caddy for web dev; also
  runs the notes backend locally), `android-builder/` (local sign + release
  scripts).
- `.claude/plans/` — implementation plans and build logs (historical record,
  including the calendar work that moved to hitome).

## Dev loop (bun for scripts/checks; Metro and Gradle run under node)

Bun runs checks, tests, and package installs. Metro and the Android build both
need real node: `--bun` shims node→bun, and bun can't load fsevents (Metro's
macOS file watcher — edits silently never reach the bundle) or run the Gradle
helper scripts.

- Always `cd app/` first, then plain `bun run web:proxy` — NOT `--bun`
  (breaks file watching → stale bundles; found 2026-07-12). Edits then ship on
  save; only metro.config.js changes need a Metro restart.
- Browse the dockerized dev proxy at `http://localhost:4100`, NOT Metro's
  `:9990` directly. **The dev app there uses the production notes** (through
  `/production/`, which the proxy passes on); so does the phone's, with
  `adb reverse tcp:4100 tcp:4100`. Never run tests against it: opened at
  `:9990` the app has no backend and keeps to itself. Start the proxy from
  `tooling/dev-proxy/`: `docker compose up -d`; `production.env` there (not in
  git) holds `MITSUME_ORIGIN`. It also runs a local backend from `server/` at
  `/sync` and `/blobs/`, for trying out the server. Docker runtime is colima.
- Android hot reload: plain `bun run android:dev` — do NOT add `--bun`. The
  Gradle steps shell out to `node` (expo autolinking, entry resolution), and
  `--bun` breaks the build in ~3s at `settings.gradle`.
  (debug build under `com.miraiconcepts.mitsume.dev`, coexists with the release
  app; needs the local Android SDK, env in `~/.zshrc`.)
- Checks from `app/`: `bun run typecheck`, `bun run lint`, `bun run
  format:check`.
- Tests: local jest is broken under bun's runtime — run `bun test <files>`
  instead; CI runs jest via `bun run test`.
- Install Expo packages with `bunx expo install` (SDK 56 line), never
  `bun add expo-*@latest` (SDK 57 is out).

## Deploy & release

- Releases are SYMMETRIC: pushes to `main` only run CI checks; a `v*` tag
  builds the web image, the two backend images, AND the unsigned APK from the
  same commit — every surface ships the same version (see the version in the settings).
- Cut: bump `expo.version` + `android.versionCode` in `app/app.json` → push →
  `git tag vX.Y.Z && git push origin main vX.Y.Z` → green → sign + publish with
  `tooling/android-builder/sign-release.sh` → Obtainium + Watchtower deliver.
  See `docs/Release.md`, `docs/Deploy.md`.

## Invariants

- **The sync and blob volumes are the only copy of your notes.** The app is
  local-first, so a device holds a replica, not the archive. Backups cover
  `MITSUME_SYNC_VOLUME` and `MITSUME_BLOBS_VOLUME`.
- **Every app shares the production notes**, development builds included. Web
  derives the server from the page origin; the APK has it baked in from the
  Actions variable `MITSUME_HOST`, and off the tailnet keeps working from its
  own copy (`notes/persistence.ts`) until it can sync.
- Rounded UI is 4px (`Spacing.one`); a card on the canvas is 8 (`CARD_ROUND`).
- Port 8080 on this Mac belongs to an unrelated dev server; mitsume's dev proxy
  is fixed at 4100 and hitome's at 4000, so both run side by side.
