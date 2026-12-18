package com.miraiconcepts.mitsume.editor

import android.text.Editable
import android.text.Spanned

/** The colors a note is drawn in. */
data class Look(
  val text: Int,
  val accent: Int,
  val sign: Int,
  val link: Int,
  val faint: Int,
  val code: Int,
  /** Whether a done task's words are crossed out. */
  val cross: Boolean = true
)

/** A task's box in the text: where its `- [ ] ` is, and the line it is on. */
data class Box(val start: Int, val end: Int, val mark: Int, val checked: Boolean)

/** A link in the text, and where it goes. */
data class Link(val start: Int, val end: Int, val url: String)

/** A stretch of code, to draw a ground under (see the field's onDraw). */
data class Code(val start: Int, val end: Int, val block: Boolean)

/** What was drawn that can be pressed, and the code. */
class Drawn(val boxes: List<Box>, val links: List<Link>, val codes: List<Code>)

private val HEADING = Regex("^ {0,3}(#{1,6}) +")
private val QUOTE = Regex("^ {0,3}> ?")
private val TASK = Regex("^(\\s*)([-*+] \\[([ xX])\\]) ")
private val ITEM = Regex("^(\\s*)([-*+]|\\d+[.)]) ")
// `code` first, so that nothing in it is read as emphasis; ** before *.
private val INLINE = Regex(
  "`([^`\\n]+)`|\\*\\*(.+?)\\*\\*|__(.+?)__|~~(.+?)~~|\\*([^*\\s](?:[^*]*[^*\\s])?)\\*" +
    "|(?<!\\w)_([^_\\s](?:[^_]*[^_\\s])?)_(?!\\w)" +
    "|\\[([^\\]\\n]+)\\]\\(([^)\\s]+)\\)" +
    "|(?:https?://|www\\.)[^\\s<>\"`]+"
)
private val FENCE = Regex("^ {0,3}```")
private val SIZES = floatArrayOf(1.5f, 1.3f, 1.15f)

/**
 * Draws a note's Markdown in the field it is typed in, with spans alone: the
 * text is never set or changed here, so the keyboard keeps its place in it.
 * Signs are hidden, but for the lines the caret or selection is in, where
 * they are shown faint to be edited (`from`..`to`; none when not focused).
 */
object Styler {
  fun style(text: Editable, from: Int, to: Int, look: Look, bar: Int, gap: Int): Drawn {
    for (span in text.getSpans(0, text.length, Ours::class.java)) text.removeSpan(span)
    val boxes = mutableListOf<Box>()
    val links = mutableListOf<Link>()
    val codes = mutableListOf<Code>()
    var opened = 0
    var at = 0
    // Between two lines of ```: code, as written.
    var fenced = false
    for (line in text.split('\n')) {
      val end = at + line.length
      val active = from in at..end || to in at..end || (from < at && to > end)
      if (FENCE.containsMatchIn(line)) {
        fenced = !fenced
        if (fenced) opened = at else codes.add(Code(opened, end, true))
        put(text, ColorSpan(look.sign), at, end)
        put(text, InsetSpan(gap), at, end)
      } else if (fenced) {
        put(text, InsetSpan(gap), at, end)
      } else {
        line(text, line, at, active, look, bar, gap, links, codes)?.let(boxes::add)
      }
      at = end + 1
    }
    // Not closed yet: code to the end, as it will be.
    if (fenced) codes.add(Code(opened, text.length, true))
    return Drawn(boxes, links, codes)
  }

  private fun put(text: Editable, span: Any, start: Int, end: Int) {
    if (end > start) text.setSpan(span, start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
  }

  /** A sign: faint where you are, to be edited; gone elsewhere. */
  private fun sign(text: Editable, start: Int, end: Int, active: Boolean, look: Look) =
    put(text, if (active) ColorSpan(look.sign) else HiddenSpan(), start, end)

  private fun line(
    text: Editable, line: String, at: Int, active: Boolean, look: Look, bar: Int, gap: Int,
    links: MutableList<Link>, codes: MutableList<Code>
  ): Box? {
    val end = at + line.length
    var from = 0
    var box: Box? = null
    val heading = HEADING.find(line)
    val quote = if (heading == null) QUOTE.find(line) else null
    val task = if (heading == null && quote == null) TASK.find(line) else null
    val item = if (heading == null && quote == null && task == null) ITEM.find(line) else null
    if (heading != null) {
      from = heading.value.length
      sign(text, at, at + from, active, look)
      put(text, SizeSpan(SIZES[minOf(3, heading.groupValues[1].length) - 1]), at, end)
      put(text, BoldSpan(), at + from, end)
      put(text, ColorSpan(look.accent), at + from, end)
    } else if (quote != null) {
      from = quote.value.length
      // To the end of its line and no further, or the next line has it too.
      put(text, BarSpan(look.accent, bar, gap), at, end)
      sign(text, at, at + from, active, look)
    } else if (task != null) {
      from = task.value.length
      val start = at + task.groupValues[1].length
      val checked = task.groupValues[3] != " "
      put(text, BoxSpan(checked, look.faint, look.accent), start, at + from)
      box = Box(start, at + from, start + 3, checked)
      if (checked && look.cross) {
        put(text, StrikeSpan(), at + from, end)
        put(text, ColorSpan(look.faint), at + from, end)
      }
    } else if (item != null) {
      from = item.value.length
      val start = at + item.groupValues[1].length
      val mark = item.groupValues[2]
      val dot = !active && mark.length == 1 && !mark[0].isDigit()
      put(text, if (dot) DotSpan(look.faint) else ColorSpan(look.sign), start, start + mark.length)
    }

    for (m in INLINE.findAll(line, from)) {
      val start = at + m.range.first
      val all = m.value.length
      val label = m.groups[7]?.value
      if (label != null) {
        // [label](address): the label alone, as a link.
        val to = start + 1 + label.length
        sign(text, start, start + 1, active, look)
        put(text, ColorSpan(look.link), start + 1, to)
        put(text, UnderSpan(), start + 1, to)
        sign(text, to, start + all, active, look)
        links.add(Link(start + 1, to, m.groupValues[8]))
        continue
      }
      val inner = (1..6).firstNotNullOfOrNull { m.groups[it]?.value }
      if (inner == null) {
        put(text, ColorSpan(look.link), start, start + all)
        put(text, UnderSpan(), start, start + all)
        links.add(Link(start, start + all, if (m.value.startsWith("www.")) "https://${m.value}" else m.value))
        continue
      }
      val edge = (all - inner.length) / 2
      if (m.groups[1] != null) codes.add(Code(start + edge, start + edge + inner.length, false))
      val style: Any? = when {
        m.groups[1] != null -> null
        m.groups[4] != null -> StrikeSpan()
        m.groups[5] != null || m.groups[6] != null -> LeanSpan()
        else -> BoldSpan()
      }
      sign(text, start, start + edge, active, look)
      if (style != null) put(text, style, start + edge, start + edge + inner.length)
      sign(text, start + all - edge, start + all, active, look)
    }
    return box
  }
}
