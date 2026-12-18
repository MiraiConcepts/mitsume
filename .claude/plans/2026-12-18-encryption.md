# End-to-end encryption: the server can't read the notes

Status: **plan only, nothing built.** Written 2026-12-18 after three research
passes (sources at the end). Each step starts on "go with step N".

**Decided (2026-12-18):** a passphrase plus a recovery code; the Android
editor (editor plan, step 4) comes first, then this. **Open:** where the web
app comes from.

## The goal, exactly

**Anyone or anything with a shell on the notes host (including an AI agent
there) can't read your notes, photos or files, and can't trick your devices
into handing them over.** It may still see that you use mitsume, when and how
much, and it can delete or withhold data (see "What still leaks").

## Two things are needed, not one

1. **Encrypt everything on your devices before it leaves them.** The host only
   ever stores sealed data and never has the key.
2. **The host must stop serving the web app.** Today the host sends your
   browser mitsume's code. An agent there could change that code to send it
   your key the next time you open the page, and no encryption stops that.
   Every serious encrypted app (Signal, Obsidian, Anytype) either has no web
   app or says plainly that you trust whoever serves it. The Android app is
   already safe: it comes from GitHub and is signed on your Mac.

## Where the web app would come from (your choice, decision 1)

| Option | How | Notes |
|---|---|---|
| **A. From your Mac (recommended)** | A small local server on the Mac serves the web build at `http://localhost:…`; you open that in your browser | Nothing to trust but your Mac and GitHub. Works only on this Mac, as now in practice |
| B. GitHub Pages | The web build is published there; it talks to your tailnet host | Trust moves to GitHub. Chrome may ask permission to reach your network; needs testing |
| C. No web app | Mac uses… nothing, or a desktop app later | Simplest and strictest, but you lose mitsume on the Mac |

## What gets built

### Keys

- **One random 256-bit key** for all your notes, made once. Never derived from
  a password, so the password can change without re-encrypting anything.
- Kept on each device: Android's secure store (Keystore-backed); on web a
  key the page can use but can't copy out.
- **To add a device you type your passphrase.** The server keeps the key
  sealed twice: by your passphrase (Argon2id) and by a **recovery code** shown
  once, to keep in your password manager. Forget both and the notes are gone:
  there is no reset, by design.

### Text sync: a small relay instead of Hocuspocus

- Hocuspocus has no encryption, and it can't merge what it can't read. It's
  replaced by a **small relay** (a few hundred lines, Node + SQLite, same
  container slot): it stores and passes on sealed changes, nothing else.
- Each device seals every Yjs change (AES-256-GCM, bound to the document,
  device and a running number, chained to the device's last change) and sends
  it. Devices merge, as Yjs already does; offline edits merge later as now.
- Now and then a device seals the whole doc as a **snapshot**, and changes it
  covers are dropped once every device has them. Two devices doing it at once
  is harmless.
- Each device's own saved copy (browser storage, Android file) stays as today.
- **Checks against a lying server:** every change is sealed and numbered, so
  the host can't forge, edit or swap them. A device remembers the newest state
  it has seen and **warns if the server offers an older one**, or if a device's
  numbers have gaps. Each device writes a sealed "last seen" note, so you can
  see if one stops getting updates.

### Photos and files

- Each one sealed before upload, in 1 MB pieces (so a 50 MB file never sits in
  memory whole). Originals too.
- **Named by a keyed hash** instead of today's plain SHA-256: the host can no
  longer check "do you have this known picture", and a photo is still stored
  once.
- Keeping, Copy, Save, Share and the canvas work on the unsealed copy each
  device already keeps.

### Link previews (decided: fetched once, saved sealed)

- The first device that can fetch a link's page (the phone; a browser can't
  read other sites) does it once, and **saves the title and picture sealed in
  the notes**, the picture stored like a photo. Every device shows that saved
  preview, the web included; nobody fetches it again.
- The host never sees the link. A link added on the Mac shows its address
  until the phone next opens mitsume and fills it in.
- The host's preview fetcher is removed.

### Crypto toolset

The same algorithms everywhere, so web and Android read each other's data:
**AES-256-GCM, HKDF, HMAC-SHA256, Argon2id**. On Android
`react-native-quick-crypto` (native, fast: a 12 MB photo in well under a
second); on web the browser's built-in WebCrypto, with a small WASM Argon2. One
shared module, with fixed test values checked on both.

### Backups

Your devices pull a **sealed backup to the Mac** on a schedule, so the host
deleting or holding back data is recoverable. The `.backups/` folder here
(534 MB, plain today) becomes sealed backups.

## What still leaks (can't be hidden)

- **When and how much you write**, how many photos and their rough sizes
  (sizes padded to buckets to blur this), your devices' tailnet addresses.
- The host **can delete or hold back** data: devices notice and the Mac backup
  recovers it, but it can't be prevented.
- **What the host already saw:** your current notes have been readable there.
  Moving over can't undo that, so change any passwords or secrets that are in
  your notes.

## Steps

Times are my working sittings (about 2 to 3 hours each). **About 9 to 12 in
all**, roughly two weeks at the pace we've been going. Every step works on
test notes first; your real notes are only touched in step 7, with a backup.

1. **Crypto core and keys (2 sittings).** The shared module, the keyring
   (passphrase and recovery code), the unlock screen, test values passing on
   web and on your phone. Nothing synced yet.
2. **The relay and the new sync (2 to 3 sittings).** Server and client, tested
   between two browsers and your phone on a private test server: offline,
   both writing at once, snapshots, a "lying server" test. *Gate: you try it.*
3. **Sealed photos and files (2 sittings).** Upload, download, keeping,
   originals, Copy/Save/Share, on web and Android.
4. **Web app off the host (1 sitting).** Per decision 1; the host stops
   serving it, and only answers your Mac's page.
5. **Previews saved in the notes (1 sitting).** Fetched once on the phone,
   saved sealed; the host's fetcher removed.
6. **Safeguards and backups (1 sitting).** Rollback and gap warnings, device
   "last seen", sealed backups to the Mac.
7. **Moving your notes over (1 sitting, with you).** Full plain backup on the
   Mac; one device seals everything and uploads it; every device checked;
   then, **with your yes**, the plain copies on the host are wiped (and old
   host snapshots, since a plain delete may leave traces on an SSD).

## Decisions for you

1. **Web app from:** your Mac (A), GitHub Pages (B), or none (C)? Still open.
2. ~~Link previews~~: fetched once and saved sealed (your idea).
3. ~~Passphrase~~: yes, with a recovery code.
4. ~~When~~: after the Android editor.

## Sources

- Yjs encrypted-sync design: secsync spec and security notes,
  https://github.com/nikgraf/secsync (used as a checklist; the library itself
  is unmaintained since 2024); Yjs forum,
  https://discuss.yjs.dev/t/implementing-end-to-end-encryption/308 ;
  USENIX Security 2026 paper on E2EE collaborative documents,
  https://www.usenix.org/system/files/conference/usenixsecurity26/sec26_prepub_knabenhans.pdf
- No encryption in Hocuspocus: https://github.com/ueberdosis/hocuspocus/releases
- The served-web-app problem: CryptPad threat model,
  https://blueprints.cryptpad.org/document/threatmodel/ ; Mozilla 2026,
  https://hacks.mozilla.org/2026/05/trustworthy-javascript-for-the-open-web/ ;
  Obsidian Sync security, https://obsidian.md/help/sync/security
- Crypto on Android: https://crypto.margelo.com/docs/introduction/coverage ;
  key storage, https://docs.expo.dev/versions/v56.0.0/sdk/securestore ;
  file reading in pieces, https://docs.expo.dev/versions/v56.0.0/sdk/filesystem.md
- Secure deletion limits: https://man7.org/linux/man-pages/man1/shred.1.html
