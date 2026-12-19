# A real Markdown editor for the notes (CodeMirror 6)

Status: **steps 1 and 2 built (2026-12-18), not released; step 3 next.** Each step starts on "go with step N".
Written 2026-12-18, after v0.1.9; v0.1.10 (not yet released) still has the
painted-on Markdown this replaces.

## Why

The notes are plain text fields (`NoteInput`, a `<textarea>` on web, a native
`TextInput` on Android) with formatting drawn over them (`NoteLook`). Every
feature is a trick that keeps letters the same width as the hidden field's:
blank stand-ins for `- [ ]`, `> ` and `## ` (`showBoxes`/`readBoxes`), a caret
drawn by hand in large headings, clicks put right afterwards, a `::selection`
override. Each brought its own odd cases (`# ` then `##`, the black `>`, fast
typing after `> `). None of it has been tried on Android at all.

CodeMirror 6 is an editor made for this: the text stays Markdown, and what is
shown is decided by decorations over a syntax tree.

## What you get

- Headings really large, quotes with a bar, task boxes, bold, italic, code,
  links: drawn by the editor, so caret, selection, clicks, undo and copy are
  right without tricks.
- **Signs hide unless the caret is on that line** (as in Obsidian). On the
  line you see `## ` in grey, so you always know what you're writing and can
  edit it. `# ` then `##` is then plainly visible as what it is.
- Copy gives Markdown; spellcheck stays on.
- Nothing is converted: a chunk is still one `Y.Text` of Markdown. Cards,
  export, archive, sync and old app versions are untouched.

## What research found (2026-12-18, sources at the end)

1. **Web is low risk.** CodeMirror mounts in the page like any element; no
   WebView, no bridge. `y-codemirror.next` 0.3.6 (MIT) binds one editor to one
   `Y.Text`, which is our chunk model.
2. **Android is the risk.** One editor per chunk would mean one WebView per
   chunk: not viable. It has to be **one WebView for all of a leaf's notes**
   (Expo DOM component, built into SDK 56), with the `Y.Doc` copied into it.
   CodeMirror's Android typing bugs cluster around hidden signs and widgets,
   which is exactly what we use; fixes land steadily, Joplin ships it on
   mobile, but only typing on the real phone with Gboard settles it.
3. **No ready-made "live preview" package is good enough** (all small or
   demos). We write ~300 lines of decorations ourselves, the standard way.
4. **Many editors on one page is unmeasured** beyond ~10. A leaf can have many
   chunks, so this is measured first, with lazy mounting as the answer.
5. **An alternative exists for Android only:** `react-native-live-markdown`
   (native field, styled ranges). Safer typing, but it cannot hide signs or
   draw task boxes, and has one heading size. Kept as the fallback.

## Design

### Shape

```
Notepad (stays: rows, sections, photos, link cards, scrolling)
  └─ per text chunk:  NoteEditor  (new; replaces NoteInput + NoteLook)
        web:     CodeMirror view in a <div>, bound to the chunk's Y.Text
        android: step 4 decides (one WebView for the notes, or fallback)
```

- `src/editor/` (new, web-only code, no React Native imports):
  - `note-editor.ts`: makes a view from a `Y.Text`: `ySync`, our keymap,
    the look, the theme.
  - `look.ts`: the decorations, from the syntax tree and the selection.
    Pure: `(state) -> ranges`, so it is unit tested without a browser.
  - `keys.ts`: Enter continues lists, `[]`+Space makes a box, mod+K, mod+Enter,
    Backspace at a chunk's start, arrows that leave a chunk.
  - `theme.ts`: font, sizes from the settings, colors from `theme`.
- `components/notes/note-editor.web.tsx`: the React wrapper; registers with
  the editor hub; `note-editor.tsx` stays the native field until step 4.

### Decisions (defaults; say if you want another)

| # | Decision | Default |
|---|---|---|
| 1 | Signs | Hidden unless the caret (or a selection) is on the line |
| 2 | Task box | A real checkbox widget in place of `- [ ]`; the caret skips it; Backspace after it removes it (as now) |
| 3 | Undo | One undo stack per leaf: typing, cards and archive in the order you did them (today typing is the browser's own, separate) |
| 4 | `---` | Still splits the chunk; done in the keymap, as one step |
| 5 | Link-only chunk | Card as now; its address is a small editor with no formatting |
| 6 | Editing on a card (canvas) | The same editor, inside the card |
| 7 | Android until step 5 | Keeps today's native field, with the painted look switched **off** there (plain Markdown, task boxes only, as in v0.1.9) |

### What goes away (web)

`note-look.ts(x)`, `heading-caret`, `use-heading-press`, `apply-edit.web`,
`use-copy-boxes`, `field-lines.web`, `row-keys` on web, the `::selection`
rule, and the stand-in half of `text-edit.ts` (`showBoxes`, `readBoxes`,
`outsideBox`). About 900 lines out, about 700 in.

### What must keep working (the checklist for step 2)

- Walking the page: arrows, Backspace and Delete across chunks, onto photos
  and link cards (today `onKeyPress` in `notepad.tsx`, ~120 lines of rules).
- Pasting photos, files, and one or several links into a note.
- mod+click opens a link; ⌘A twice selects the leaf; Esc.
- Focus after split, merge, new chunk, "press beside a section".
- The bar's Checkbox and New card buttons (editor hub).
- Card heights (cards read the same `Y.Text`; unchanged).
- Sync from another device while you type (caret must not jump).

### Risks

| Risk | How it's met |
|---|---|
| 100+ editors on a long leaf are slow | Measured in step 1 with 200 chunks. If slow: mount editors only near the viewport, static text elsewhere |
| Two copies of Yjs get bundled (has bitten us before) | `y-codemirror.next` must resolve to the app's `yjs`; checked in step 1, pinned in Metro if needed |
| Caret jumps when a remote edit lands | `ySync` maps the selection through changes; tested with two browsers in step 3 |
| Editor on a zoomed canvas card | CodeMirror supports scaled editors; verified in step 1 |
| Android typing (Gboard, autocorrect, hidden signs) | Step 4 is only a prototype, judged on your phone before anything is built |
| Bundle grows ~100 kB gzip on web | Accepted; it's the core of the app |

## Steps

Each ends with something you can try. Times are my working time.

**Step 1: web prototype (about 1 hour).** A hidden test page, not the app:
one leaf's worth of editors on a local doc. Proves: the look (headings,
quotes, boxes, hidden signs), typing feel, 200 chunks, one Yjs copy, a scaled
editor. You try it in the browser. *Gate: you like how it types.*

**Step 2: the web editor, for real (about 4 to 5 hours, 2 sittings).**
`src/editor/`, the wrapper, the notepad's key rules moved into the keymap,
paste, hub, card editing, one undo stack. Android unchanged but with the
painted look off (decision 7). Unit tests for `look.ts` and `keys.ts`.

**Step 3: tests and release (about 2 hours).** The browser tests all type
into `textarea`; they move to the editor (helpers in `.e2e/app.ts` first).
Two-browser sync test with typing on both sides. Full run, then release.
*This release is web-complete; Android types plain Markdown.*

**Step 4: Android prototype (about 1 hour, plus 10 minutes of yours).** A test
screen in the dev app: one WebView with the editor, its own local doc (never
your notes). You type on your phone: Gboard, autocorrect, swipe typing, a
heading, a quote, a task, backspace over a box. *Gate: go, or fallback.*

**Step 5: Android (about 5 to 6 hours if go).** One WebView for a leaf's
notes: the doc mirrored both ways as Yjs updates (start it once, apply all in
order), photos and link cards drawn inside it from the device's files,
keyboard insets, the bar. Fallback instead (about 2 hours):
`react-native-live-markdown`, signs shown but styled, no boxes drawn in text.

## Not in this plan

Tables, images inside text, code highlighting, other people's cursors,
iOS. Step 5 of the photo plan (drag files in on the Mac) is separate.

## Sources

- Expo DOM components (SDK 56): https://docs.expo.dev/guides/dom-components/
- CodeMirror view changelog (Android fixes through 6.44):
  https://raw.githubusercontent.com/codemirror/view/main/CHANGELOG.md
- Android WebView scrolling thread:
  https://discuss.codemirror.net/t/the-unusual-scrolls-on-android-webview/9807
- Gboard and replaced ranges:
  https://discuss.codemirror.net/t/backspace-on-decoration-work-strangely-in-mobile-keyboard/7009
- y-codemirror.next: https://github.com/yjs/y-codemirror.next
- Two docs kept in step: https://discuss.yjs.dev/t/keeping-two-docs-in-sync-but-only-applying-some-transactions/2800
- Many editor views: https://discuss.codemirror.net/t/are-multiple-inactive-editorviews-inefficient/5571
- react-native-live-markdown: https://github.com/Expensify/react-native-live-markdown

## Log

**Step 1 (2026-12-18).** Prototype page: 200 editors mounted in 0.2 s, typing
within a frame, one copy of Yjs, a scaled editor draws right. Page removed.

**Step 2 (2026-12-18).** Built, with two changes to the design above:

- **No Yjs binding in the editor.** The editor is given the note as a value
  and reports changes with the whole text, exactly as the old field did
  (`note-input.web.tsx`, `editor/field.ts`). So the notepad's rules for
  chunks, breaks, the tail field and focus are untouched, and Android can keep
  the same interface. `y-codemirror.next` is not used.
- **Decision 3 (one undo stack) is not done.** Undo while typing is the
  editor's own, per note, as it was the browser's before. A leaf-wide stack
  needs the Yjs binding and is a step of its own.
- Enter after a quote starts a plain line (as it always has here); lists go on.

Checked by hand in a browser: typing, `---`, arrows and Backspace across
chunks, task boxes, mod+K, pasting links, editing on a card, mod+A twice,
undo. Unit tests for the look. **The browser tests still type into
`textarea` and fail until step 3.**

**Step 4 (2026-12-18): the WebView editor on the phone, and what else exists.**
Tried on the phone (`src/editor/phone-lab.tsx`, `/lab` in a dev build): the
text comes out right, but going to the next line after a heading is slow and
it "feels funky". Three research passes then:

- Apps that hide Markdown signs on Android (Obsidian, Joplin, Notion) all use
  a web editor in a WebView and live with recurring keyboard bugs, mostly on
  headings, lists and boxes. Native ones (Markor, Expensify) keep signs
  visible and style them; typing is native.
- CodeMirror in a WebView can be tuned to "Obsidian-level" (don't restyle
  while the keyboard composes, keep the active line raw, fewer bridge
  messages, try `EditorView.EDIT_CONTEXT = false`, judge in a release build),
  but never to the feel of a native field.
- Native options: `@expensify/react-native-live-markdown` (real EditText +
  spans, keeps our `value` string; one heading size, signs dimmed not hidden,
  no list or task types; New Architecture, RN 0.80–0.88, needs
  `react-native-worklets`); a custom Expo module around EditText (all we want,
  1 to 3 weeks; Markwon's editor as reference); Software Mansion's
  enriched-markdown input (uncontrolled, rewrites the Markdown: poor fit).

Step 5 as planned (one WebView for a leaf's notes) is **on hold** until the
choice below is made.

**Native test (2026-12-18): `@expensify/react-native-live-markdown` 0.1.381 on
the phone** (`src/editor/native-lab.tsx`, parser `notes/markdown-ranges.ts`).
Typing is native and the styling is right, but:

- A custom `lineHeight` on the field breaks it: text is drawn above where the
  box was measured (over what is before it). Without it, lines are Android's
  own, tighter than the notes'.
- **It flickers.** With a heading and an empty line after it, the heading
  jumps down for single frames and back, a few times a second (seen frame by
  frame in a screen recording of real Gboard typing). Likely the tool's open
  issue about content jumping on a new line under the New Architecture.
- Import `src/MarkdownTextInput` directly: the package index loads its own
  parser, which throws without a patched `html-entities`.
- An uncontrolled, empty one is laid out over what is above it.

So not usable as it is. Next would be patching its Android side, or our own
module, or leaving Android plain.

**Second research round (2026-12-18), four passes.**

- **live-markdown's flicker and overlap are known and probably avoidable by
  how it is used.** Its wrapper is a `display: contents` view that can fall to
  the top of its parent when it shares that parent with other views
  (Expensify/App carries two React Native patches for this, not upstream:
  `patches/react-native` 005 and 022). To try, in order: the input as the sole
  child of a plain View of its own; no `lineHeight`; `textAlignVertical: 'top'`
  and `paddingVertical: 0`; `parser` and `markdownStyle` as module constants;
  heading size within ~2pt of the body's. Our practice notes A had a label as
  a sibling, which fits what was seen. Last resort: patch its
  `MarkdownTextWatcher` to format in `onTextChanged` (issue #35's fix).
- **Software Mansion's enriched-markdown input: out.** WYSIWYG that re-emits
  the note in its own dialect on every edit, no task lists or code yet, no
  controlled value (remote changes reset the caret).
- **Nothing mature hides signs natively.** Quietmark (MIT, one author, days
  old, Rust core) does it on paper; use as a reference at most. Google's
  Jetchat sample hides marks with Compose `OutputTransformation` (a pattern,
  not a library; custom Compose views are documented from SDK 57). Our own
  EditText module stays the dependable route to hidden signs: 1.5 to 3 weeks.
- **Rendered until tapped** (Logseq, Roam): proven; disliked for text
  shifting, the caret landing in signs, the keyboard dropping between blocks.
  Avoidable with equal metrics, a tap-to-offset map, input-to-input focus.

**Our own text box, prototype (2026-12-18).** `app/modules/mitsume-editor`
(Expo module, Kotlin): an `AppCompatEditText` whose text is the Markdown,
styled by spans alone (`Styler.kt`; never `setText`), signs hidden with
zero-width `ReplacementSpan`s but on the caret's lines, task boxes drawn and
tappable, its own height told through `shadowNodeProxy.setStyleSize`. Props:
`value`, `colors`, `font`, `placeholder`; event `onChangeText`. On the
practice screen as "Ours" (`src/editor/own-lab.tsx`). Built and installed on
the phone; three boxes laid out with their own heights, no crash. Not yet
judged by hand; not wired into the notes.

**Wired into the notes on Android (2026-12-18, dev build only).**
`NoteInput native` renders `components/notes/native-note.tsx` where
`hasEditor`; the notepad passes it and drops `TaskBoxes` there. The canvas
card editor keeps the plain field (its card heights are measured from plain
text). The module gained `onSelection`, `onKey` (Backspace at the start),
`plain`, `crossOut`, `blur`, `select`, underscore italics, named links, code
blocks (grounds drawn in `onDraw`), link taps. Not yet tried by hand in the
notes: joining notes with Backspace, `---`, links' cards, keeping the caret
above the keyboard, tapping outside to leave a note.

**After v0.1.11 (2026-12-19).** A round of fixes from use, recorded in
docs/Requirements.md #54: clips, the rail's foot, wider cards, the strip, a
section's move button, and on Android the box's Backspace and the caret's
room. Parked: translation, dictation and spelling by a model on the phone
(ML Kit translation, Android's recogniser, Gemini Nano where the phone has it,
or a small model inside the app).
