# Photos, files and an archive

Status: **steps 1 to 4 built, 2026-12-17 (v0.1.9); step 5 is not.**
needed a go.

## What it is for

1. Photos show at once, after a reload and offline too.
2. Nothing loses quality on its way through mitsume.
3. Nothing is lost by accident.

You are online nearly always; offline must still work as a notes app.

## Decided

- **Every device has the original of every photo**, whatever the connection
  (107 MB for 47 photos in the last backup). On screen a lighter copy will do;
  **copying and saving are always full quality**, offline too.
- **No video for now**, so the 50 MB limit stays. Attached files up to 10 MB are
  on every device too; larger ones are fetched when opened.
- **Copy is the main way out** (9 times in 10); Save is there for the rest.
- **Photo actions**: select a photo, and the bottom bar has Copy, Save, Share
  (phone) and Archive, in the notes and on the canvas, web and phone.
  Right-click on the Mac has the same list. Holding stays free for dragging.
- **A GIF copied on the web** is a still in other apps, as browsers allow no
  more. Say so, with Save beside it; also put the moving one on the clipboard as
  HTML, for apps that take that. Pasted back into mitsume it moves.
- **Save gives the file untouched. Share takes the location out, and never
  converts**: a HEIC goes as it is, its location too, which can't be taken out.
- **Sharing to mitsume** asks which leaf, and adds it at the end of that.
- **Offline**: a red strip across the top that says so, and how much waits to
  be uploaded. Nothing while all is well.
- **Archive takes the place of Delete**, for a leaf, a section or a photo. It
  keeps things for as long as you like. An icon above the gear opens it: newest
  first, each with Put back and Delete for good. (Emptying it after 30 days may
  come later.)

## How it works

- The server has everything. A device has copies it can download again, apart
  from what still waits to be uploaded.
- A file goes by its SHA-256, so it never changes under its name. To sync is to
  find out which are missing.
- No new database: IndexedDB on web, files in the app's storage on Android,
  SQLite (notes) and plain files (photos) on the server.
- What is archived stays in the notes doc, marked so, with the place it came
  from. Its photos stay on the server.

## Steps

### 1. Photos on every device
Read stored photos before the first screen. Download what is missing in the
background: display copies first, then originals. After a sync, remove copies of
what was deleted for good elsewhere, never one that waits to be uploaded. The
red strip. The phone stops dropping originals it has uploaded.
*Done when* a photo added on the phone shows on the Mac, and copies at full
quality, with the server cut off and its leaf never opened there.

### 2. Archive
Before anything that makes deleting easier. Put back returns a photo to its
section, or to the end of its leaf if that is gone.
*Done when* a leaf, a section and a photo each go in and come back as they were,
also with a second device changing things meanwhile.

### 3. Copy and Save
The bar and right-click. Save; the GIF message; pasting inside mitsume reuses
the same original.
*Done when* what is saved has the same hash as what went in.

### 4. Phone: Share, Copy, and sharing to mitsume
One Android build, so one reinstall. Copy puts the original file on the
clipboard, which needs some native code.

### 5. Mac: drop files on the window

## Open

- Which apps take a moving GIF from the clipboard: to be tried with yours.
- Browsers can clear storage when a disk is very full; photos then download
  again.
- An older mitsume knows nothing of the archive and would show what is in it:
  release that step to all devices together.

## Not in this plan

Video and files over 50 MB, opening the web app with the server out of reach,
encryption.
