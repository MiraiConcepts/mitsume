package com.miraiconcepts.mitsume.editor

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The native text field notes are written in on Android (see EditorView). */
class EditorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MitsumeEditor")

    View(EditorView::class) {
      Events("onChangeText", "onFocusChange", "onOpenLink", "onSelection", "onKey", "onPaste", "onRoom")

      Prop("value") { view: EditorView, value: String -> view.setValue(value) }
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
