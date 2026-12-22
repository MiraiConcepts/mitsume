package com.miraiconcepts.mitsume.editor

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/** A note, and how many of the field's own changes are in it. */
class Note : Record {
  @Field val text: String = ""
  @Field val seen: Int = 0
}

/** The native text field notes are written in on Android (see EditorView). */
class EditorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MitsumeEditor")

    // It takes `note` and counts its changes: index.ts asks before using it.
    Constants("counts" to true)

    View(EditorView::class) {
      Events("onChangeText", "onFocusChange", "onOpenLink", "onSelection", "onKey", "onPaste")

      Prop("note") { view: EditorView, note: Note -> view.setNote(note.text, note.seen) }
      Prop("colors") { view: EditorView, colors: Map<String, String> -> view.setLook(colors) }
      Prop("font") { view: EditorView, font: Map<String, Double> ->
        view.setFont((font["size"] ?: 16.0).toFloat(), (font["line"] ?: 26.0).toFloat())
      }
      Prop("placeholder") { view: EditorView, words: String? -> view.setPlaceholder(words) }

      Prop("plain") { view: EditorView, plain: Boolean? -> view.setPlain(plain ?: false) }
      Prop("crossOut") { view: EditorView, cross: Boolean? -> view.setCross(cross ?: true) }

      AsyncFunction("focus") { view: EditorView -> view.focusField() }
      AsyncFunction("blur") { view: EditorView -> view.blurField() }
      AsyncFunction("select") { view: EditorView, start: Int, end: Int -> view.select(start, end) }
    }
  }
}
