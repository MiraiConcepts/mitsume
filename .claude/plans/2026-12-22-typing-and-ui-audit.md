# Typing and UI audit, 2026-12-22

Audited tree: started on the uncommitted section-title work, finished on `85b4499` (v0.1.19). Batch 1 (`a91bae1`) and batch 2 are fixed (see their status); the rest is not.
Five read-only audits on an empty notebook at `:9990`; the real notes were never opened.

Marks: **[2x]** reproduced or run again by the lead. **[ok]** confirmed once by an audit (real keys, unit run or driver).
**[code]** read, not run. **[phone]** needs a device. Paths are under `app/src/` unless given; `EditorView.kt`, `Assist.kt`,
`Styler.kt` are in `app/modules/mitsume-editor/android/`.

## Batch 1: loses or corrupts text

Status, 2026-12-22:
- Fixed, with unit tests: 1, 2, 6, 7, and the text merging behind 12.
- Fixed, retyped in the browser: 3, 4, 5, 8 (undo now also takes the break back), and 1 and 6 again.
- Written and compiled, but not run on a phone: 10, 11, 12. The unmount save for 13 is not tried on a phone.
- 9 is only narrowed: auto-clear waits for the server. Archiving or merging by hand can still lose another device's offline words.

1. **[2x]** Emoji beside a similar emoji become `��` and sync. `diffEdit`, `notes/text-edit.ts:21`. Never cut inside a surrogate pair, at either end.
2. **[2x, store]** Undo after a temporal leaf cleared itself destroys the section. `clearOld`, `notes/store.ts:1421`. Archive outside `UI_ORIGIN`.
3. **[ok, twice]** Cmd+A, Backspace in a section title archives a section; Cmd+A then typing appends. Undo brought it back in one run, not in another. `use-select-all.web.ts:36`. Return early for a plain input.
4. **[2x]** After Cmd+Enter, typing that repeats the whole note above loses that part (`a`, then `apple` gives `pple`). `row-keys.ts:53`, `notepad.tsx:350`.
5. **[2x]** Pasting text that ends in `---` leaves a stale field; the next key duplicates it. `note-input.web.tsx:139`. Always `show()` after a split.
6. **[2x, store]** Undoing a pasted link takes what was typed after it. `addLinks`, `store.ts:1079`.
7. **[2x, store]** Redoing an archive stores the old text. Clear redo when the notes change.
8. **[ok]** Undo after a break puts deleted text in the wrong note, and can't undo the break. `notepad.tsx:350`, `editor/note-editor.ts:283`.
9. **[2x, store]** Offline words are lost when another device archives, merges or clears that card first; also an empty leaf deleted elsewhere. Needs a design: mark cards archived instead of moving them. Until then hold `clearOld` until the first sync.
10. **[code, read twice]** Phone ignores a real change that matches text it had earlier; the next key writes the old text back. `EditorView.kt:127`.
11. **[code, read twice]** Phone crashes on Enter after a list number above 2147483647. `Assist.kt`, `number.toInt()`. Use `toLongOrNull`.
12. **[code]** Phone: a remote change arriving between two keys can be overwritten.
13. **[phone]** Phone: a title may be lost when you tap another leaf without Enter. `section-head.tsx:46`.

## Batch 2: keys, focus and undo

Status, 2026-12-22: all 16 fixed.
- Retyped in the browser: 1 to 7, 9 and 11 to 15; of 10 only search, with a made-up composing key; of 16 only a Russian undo.
- Unit tests: 1, 2, 4, 5, 6, 14, 15, 16 (the letters).
- Not tried: 8 with a card selected on the canvas, a real input method, Ctrl+Y on the canvas, Esc while composing in a title or a card.
- Left: taking away the break under a photo or link can't be undone (only joined text can). Android has no Tab, no undo and the old list rules (batch 5). Batch 3's item 7 is done here for the notes: lines read by their own direction.

1. **[2x]** Second Backspace after a merge eats a letter of the note above. `mergeChunkUp` returns the caret before the newline (`store.ts:908`; two unit tests assert it).
2. **[ok]** Merges can't be undone.
3. **[ok]** Caret at the start, not the end, after pasting text with a break. `notepad.tsx:358`.
4. **[ok]** Enter on an empty 2nd list item doesn't end the list. `note-editor.ts:228`, `nonTightLists: false`.
5. **[ok]** Enter at the start of a task breaks its box. `editor/look.ts:14`.
6. **[ok]** Tab leaves the note; no key nests a list item.
7. **[ok]** Esc from search or the icon picker, and Enter in a title, leave the caret nowhere.
8. **[ok]** Backspace archives the selected card behind an open menu, or after writing a title. `use-hotkeys`, `use-block-keys`, `use-card-keys`, `use-undo-last` lack the `aria-modal` check.
9. **[ok]** Cmd+Z after Enter or Cmd+Backspace undoes an older archive instead. `use-undo-last.web.ts:21`.
10. **[ok]** Esc during an IME composition discards a title or closes search; Up/Down moves the results. Guard on `isComposing || keyCode === 229`.
11. **[ok]** Arrows leave Hebrew and Arabic notes at the wrong edge.
12. **[ok]** `focusable={false}` does nothing on web: section tools take the caret, and Tab stops on invisible fillers.
13. **[ok]** Menus neither take nor trap focus. Overlays stack, and one Esc closes both. Esc in "Delete it for good?" leaves the archive.
14. **[ok]** `---` in a code fence splits the note. Enter after a typed `---` leaves a blank line. With a section selected, typing and Cmd+X do nothing.
15. **[ok]** Delete at the end of a list line joins raw markup. Pasting `- [ ] x` into an empty task doubles the marker. `1. [ ] a` continues without a box.
16. **[code]** Shortcuts miss on Cyrillic and Greek layouts; Ctrl+Y doesn't redo on the canvas.

## Batch 3: links, search and matching looks

1. **[ok]** Links swallow CJK punctuation. `notes/links.ts:13,16`.
2. **[ok]** Named links with brackets in the address break. `links.ts:13`, `Styler.kt:38`.
3. **[ok]** Several links pasted over a selection make broken Markdown.
4. **[ok]** Notes and cards disagree on links: email, `mailto:`, `HTTPS://`, `WWW.`, localhost, IDN, titles, comma-joined, in code. Draw both from `findLinks`.
5. **[ok]** Notes and cards disagree on Markdown: `~~x~~`, `snake_case_name`, `***both***`, `####`, fences, nested quote lists, escapes, full-width spaces. `notes/markdown.ts:41,95`.
6. **[ok]** Search: lines with `İ` are never found; NFC/NFD, full-width, `ß`, curly quotes and accents don't match. `notes/search.ts:23`.
7. **[ok]** RTL text aligns left in notes, right on cards.
8. **[ok]** Excerpts, long download names and preview titles can cut an emoji. Previews: `İ` shifts titles, `&eacute;` stays raw; they always ask for English [code].
9. **[ok]** YouTube `/v/ID`, `#t=30` and `t=1:30` are missed.

## Batch 4: titles, archive and temporal leaves

1. **[2x, store]** Export and Copy section leave titles out. `notesText`, `store.ts:1490`.
2. **[ok]** The archive doesn't show a section's title. `archive-screen.tsx:110`.
3. **[2x, store]** A title is lost when its section starts with a blank note; an old title replaces the new one on restore.
4. **Fixed 2026-12-22, unit test.** A temporal leaf put back is emptied again at once. `restoreLeaf`, `store.ts:1448`.
5. **[2x, store]** A clock one minute ahead makes a new note count as expired. `store.ts:664`.
6. **[2x, store]** Neighbouring sections come back in the wrong order; `---` at the very top leaves the title on the blank section; titling doesn't restart the time.
7. **[code]** If browser storage can't open, "Loading notes…" stays with no message.

## Batch 5: Android parity

1. **[code]** Paste keeps foreign styling, `￼` and loses bullets; copy puts editor colours on the clipboard.
2. **[ok, rule only]** Links keep the full stop or `)`; bold ones can't be tapped; `[x](notes)` fails unhandled.
3. **[code]** Links stay dead after the keyboard closes.
4. **[ok, rule only]** Enter and Backspace differ from web: no renumbering, nested empty items, fences, marker removal.
5. **[code]** Backspace can't remove a blank first note, or one under a photo.
6. **[code]** Text, links, video and audio can't be shared in; unreadable files vanish silently.
7. **[code]** Back can close the share screen under an open menu.
8. **[code]** In Arabic or Hebrew tasks, tapping the words ticks the box.
9. **[ok, rule only]** Emphasis differs (`2 ** 3 ** 4`, `a__b__c`, `\*`). No undo for typing.

### 10-second phone checks, in a throwaway leaf
1. Type `[]`, then two quick spaces: the box stays.
2. Hold Backspace at the start of a second note: the caret stays at the join.
3. Type `milk`, tap Checkbox, type `y`: it reads `milky`.
4. Compose a Japanese or Pinyin word in a list, Enter twice: one new item.
5. Swipe a word right after Enter in a list: no lost letters.
6. Write a section title, tap another leaf, come back: the title is there.
7. Slide on the space bar leftwards past a box: the caret gets past.

## Batch 6: looks, icons and wording

1. **[ok]** Section titles ignore the text-size setting (17px beside 20px text). `section-head.tsx:132`.
2. **[computed]** Old temporal sections fade below readable contrast (text 3.0, links 1.9; AA is 4.5). Floor near 0.6.
3. **[ok]** Search and archive show raw Markdown. Boxes and inline code differ between notes and cards.
4. **[ok]** Icons: `apple` draws cherries, `bowl` draws a bone; two duplicate pairs; `dot` and `dot-outline` nearly blank; two brand marks. Search misses burger, bunny, passport, link and others.
5. **[ok]** Icon meaning: the down arrow is both "Move down" and "Move section to the end"; search is blue or grey; Export's arrow looks like share.
6. **[ok]** `⌘` and `⌫` undersized on key caps. Canvas selection has square corners. Section tools are 32x24 with Copy beside Archive.
7. **[ok]** Long titles stop at 70% of the row; long file names are cut at the end on web. The leaf menu can't scroll in a short window.
8. **[ok]** Labels: card checkboxes, notes and photos lack names or roles; "Give the section a title" is said when it has one. The page has no `<title>` in dev.
9. **[ok]** Wording: "Clear … after" archives; "New card" makes a section; mixed apostrophes.
10. **[code]** Small drift: menu shadow 0.4/0.5, pressed opacity 0.6/0.7, hard-coded `#6E6C7A` at 3.25:1.

## Not tested
A real IME, Safari and Firefox, anything on a phone, two live devices syncing, two tabs, the system clipboard, card dragging,
link and video cards, animation. The Playwright suite can't start inside this session's sandbox.
