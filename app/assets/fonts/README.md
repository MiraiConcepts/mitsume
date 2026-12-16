# IoskeleyMono.ttf

Ioskeley Mono by Ahmed Hatem (github.com/ahatem/IoskeleyMono), under the SIL
Open Font License (IoskeleyMono-OFL.txt): the Semi-Condensed regular, cut to
Latin characters, as the blog has it.

Two changes were made with fontTools: it was unpacked from WOFF2, which Android
can't read, and U+2006 was added, a blank 0.025em wide. With plain spaces, which
in a monospaced font would be too wide on their own, that fills the place of a
task's `- [ ]` under its box (`showBoxes` in src/notes/text-edit.ts). Another
font needs the same.
