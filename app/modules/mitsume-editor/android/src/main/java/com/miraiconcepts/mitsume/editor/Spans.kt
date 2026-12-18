package com.miraiconcepts.mitsume.editor

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.text.Layout
import android.text.TextPaint
import android.text.style.ForegroundColorSpan
import android.text.style.LeadingMarginSpan
import android.text.style.MetricAffectingSpan
import android.text.style.RelativeSizeSpan
import android.text.style.ReplacementSpan
import android.text.style.StrikethroughSpan
import android.text.style.UnderlineSpan

/**
 * Every span the editor puts on a note is one of these, so that it can take
 * its own off again and leave the keyboard's (the word being composed) alone.
 */
interface Ours

class SizeSpan(scale: Float) : RelativeSizeSpan(scale), Ours
class ColorSpan(color: Int) : ForegroundColorSpan(color), Ours
class StrikeSpan : StrikethroughSpan(), Ours
class UnderSpan : UnderlineSpan(), Ours

/** Bold in the note's own typeface, which has one weight: thickened. */
class BoldSpan : MetricAffectingSpan(), Ours {
  override fun updateDrawState(paint: TextPaint) { paint.isFakeBoldText = true }
  override fun updateMeasureState(paint: TextPaint) { paint.isFakeBoldText = true }
}

/** Italic the same way: leaning. */
class LeanSpan : MetricAffectingSpan(), Ours {
  override fun updateDrawState(paint: TextPaint) { paint.textSkewX = -0.2f }
  override fun updateMeasureState(paint: TextPaint) { paint.textSkewX = -0.2f }
}

/** A line is as high as its font says, also where all of it is replaced. */
private fun keepHeight(paint: Paint, fm: Paint.FontMetricsInt?) {
  if (fm == null) return
  val own = paint.fontMetricsInt
  fm.top = own.top
  fm.ascent = own.ascent
  fm.descent = own.descent
  fm.bottom = own.bottom
}

/** Signs that are in the note but not shown: they take no room. */
class HiddenSpan : ReplacementSpan(), Ours {
  override fun getSize(
    paint: Paint, text: CharSequence?, start: Int, end: Int, fm: Paint.FontMetricsInt?
  ): Int {
    keepHeight(paint, fm)
    return 0
  }

  override fun draw(
    canvas: Canvas, text: CharSequence?, start: Int, end: Int,
    x: Float, top: Int, y: Int, bottom: Int, paint: Paint
  ) = Unit
}

/** A list's dot, drawn in place of its `-` and as wide. */
class DotSpan(private val color: Int) : ReplacementSpan(), Ours {
  override fun getSize(
    paint: Paint, text: CharSequence?, start: Int, end: Int, fm: Paint.FontMetricsInt?
  ): Int {
    keepHeight(paint, fm)
    return paint.measureText(text, start, end).toInt()
  }

  override fun draw(
    canvas: Canvas, text: CharSequence?, start: Int, end: Int,
    x: Float, top: Int, y: Int, bottom: Int, paint: Paint
  ) {
    val was = paint.color
    paint.color = color
    canvas.drawText("•", x, y.toFloat(), paint)
    paint.color = was
  }
}

/** A box to tick, drawn in place of a task's `- [ ] ` with the space after it. */
class BoxSpan(
  val checked: Boolean,
  private val edge: Int,
  private val fill: Int
) : ReplacementSpan(), Ours {
  private val box = Paint(Paint.ANTI_ALIAS_FLAG)

  private fun side(paint: Paint) = paint.textSize * 1.1f

  override fun getSize(
    paint: Paint, text: CharSequence?, start: Int, end: Int, fm: Paint.FontMetricsInt?
  ): Int {
    keepHeight(paint, fm)
    return (side(paint) + paint.textSize * 0.55f).toInt()
  }

  override fun draw(
    canvas: Canvas, text: CharSequence?, start: Int, end: Int,
    x: Float, top: Int, y: Int, bottom: Int, paint: Paint
  ) {
    val side = side(paint)
    // Sitting on the baseline, a little under it, as a letter would.
    val low = y + paint.textSize * 0.16f
    val rect = RectF(x + 1f, low - side, x + side, low)
    val round = side * 0.2f
    val stroke = side * 0.09f
    if (checked) {
      box.style = Paint.Style.FILL
      box.color = fill
      canvas.drawRoundRect(rect, round, round, box)
      box.style = Paint.Style.STROKE
      box.strokeWidth = stroke * 1.3f
      box.strokeCap = Paint.Cap.ROUND
      box.strokeJoin = Paint.Join.ROUND
      box.color = 0xFF000000.toInt()
      val tick = Path().apply {
        moveTo(rect.left + side * 0.25f, rect.top + side * 0.53f)
        lineTo(rect.left + side * 0.42f, rect.top + side * 0.70f)
        lineTo(rect.left + side * 0.75f, rect.top + side * 0.34f)
      }
      canvas.drawPath(tick, box)
    } else {
      box.style = Paint.Style.STROKE
      box.strokeWidth = stroke
      box.color = edge
      rect.inset(stroke / 2, stroke / 2)
      canvas.drawRoundRect(rect, round, round, box)
    }
  }
}

/** A code block's lines, set in from its edge. */
class InsetSpan(by: Int) : LeadingMarginSpan.Standard(by), Ours

/** The bar along a quote, with its words set in from it. */
class BarSpan(private val color: Int, private val width: Int, private val gap: Int) :
  LeadingMarginSpan, Ours {
  override fun getLeadingMargin(first: Boolean) = width + gap

  override fun drawLeadingMargin(
    canvas: Canvas, paint: Paint, x: Int, dir: Int, top: Int, baseline: Int, bottom: Int,
    text: CharSequence?, start: Int, end: Int, first: Boolean, layout: Layout?
  ) {
    val style = paint.style
    val was = paint.color
    paint.style = Paint.Style.FILL
    paint.color = color
    // The room between lines is all under a line: half of it goes above, so
    // the bar is level with its words, and still joins the next line's.
    val font = paint.fontMetricsInt
    val up = maxOf(0, (bottom - top) - (font.descent - font.ascent)) / 2f
    canvas.drawRect(x.toFloat(), top - up, (x + dir * width).toFloat(), bottom - up, paint)
    paint.style = style
    paint.color = was
  }
}
