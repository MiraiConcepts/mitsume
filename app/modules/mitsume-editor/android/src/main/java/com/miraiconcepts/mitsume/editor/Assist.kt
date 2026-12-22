package com.miraiconcepts.mitsume.editor

import android.text.Editable
import android.text.Selection

// More digits than nine is no list in Markdown, but a phone number, say.
private val LIST_ITEM = Regex("^(\\s*)(?:([-*+])|(\\d{1,9})([.)]))\\s+(\\[[ xX]\\](?:\\s+|$))?")
// `[]` or `[ ]`, with or without its bullet, as the whole line so far.
private val TYPED_BOX = Regex("^(\\s*)(?:[-*+]\\s+)?\\[ ?\\]$")
private const val NEW_BOX = "- [ ] "

/**
 * What typing a note does beyond its characters: `[]` and a space write a
 * task's box, and Enter on a list goes on with it, or ends it from an item
 * with nothing in it. Done here, in the field and at once, and not by the
 * notes a moment later: typing is faster than that round trip, and would
 * have gone on in the old text meanwhile. (The same rules as text-edit.ts,
 * which every other field goes by.)
 */
object Assist {
  /**
   * After one character was typed at `at`: changes the text if a rule applies,
   * and says whether it did.
   */
  fun typed(text: Editable, at: Int): Boolean = when (text[at]) {
    ' ' -> box(text, at)
    '\n' -> list(text, at)
    else -> false
  }

  private fun lineStart(text: CharSequence, at: Int): Int {
    var from = at
    while (from > 0 && text[from - 1] != '\n') from--
    return from
  }

  private fun lineEnd(text: CharSequence, at: Int): Int {
    var to = at
    while (to < text.length && text[to] != '\n') to++
    return to
  }

  private fun box(text: Editable, space: Int): Boolean {
    val from = lineStart(text, space)
    val m = TYPED_BOX.find(text.subSequence(from, space)) ?: return false
    val box = m.groupValues[1] + NEW_BOX
    text.replace(from, space + 1, box)
    Selection.setSelection(text, from + box.length)
    return true
  }

  private fun list(text: Editable, enter: Int): Boolean {
    val from = lineStart(text, enter)
    val to = lineEnd(text, enter + 1)
    // The line as it was before Enter split it.
    val line = text.substring(from, enter) + text.substring(enter + 1, to)
    val m = LIST_ITEM.find(line) ?: return false
    if (enter - from < m.value.length) return false
    if (line.substring(m.value.length).isBlank()) {
      // An item with nothing in it: the list ends here, on a plain line.
      text.delete(from, to)
      Selection.setSelection(text, from)
      return true
    }
    val (indent, bullet, number, dot, box) = m.destructured
    val marker = bullet.ifEmpty { "${number.toInt() + 1}$dot" }
    val next = "$indent$marker ${if (box.isEmpty()) "" else "[ ] "}"
    text.insert(enter + 1, next)
    Selection.setSelection(text, enter + 1 + next.length)
    return true
  }
}
