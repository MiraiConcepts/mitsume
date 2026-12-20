package com.miraiconcepts.mitsume.editor

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewGroup
import android.view.KeyEvent
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputConnectionWrapper
import android.view.inputmethod.InputMethodManager
import android.webkit.MimeTypeMap
import androidx.appcompat.widget.AppCompatEditText
import androidx.core.view.ContentInfoCompat
import androidx.core.view.OnReceiveContentListener
import androidx.core.view.ViewCompat
import java.io.File
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.max
import kotlin.math.min

/** How many of the notes it last told of it remembers, to know an old one. */
private const val TOLD = 40

/**
 * A note's text field: Android's own, so the keyboard works in it as in any
 * app, with its Markdown drawn by Styler as you type. The note is plain
 * Markdown, in and out. It is as high as its text and says so itself.
 */
@SuppressLint("ViewConstructor")
class EditorView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onChangeText by EventDispatcher()
  private val onFocusChange by EventDispatcher()
  private val onOpenLink by EventDispatcher()
  private val onSelection by EventDispatcher()
  private val onKey by EventDispatcher()
  private val onPaste by EventDispatcher()
  private val onRoom by EventDispatcher()

  private var look = Look(Color.WHITE, Color.YELLOW, Color.GRAY, Color.BLUE, Color.LTGRAY, Color.DKGRAY)
  private var boxes: List<Box> = emptyList()
  private var links: List<Link> = emptyList()
  private var codes: List<Code> = emptyList()
  // The lines last drawn with their signs shown.
  private var shown = -1 to -1
  private var applying = false
  // Where one character was just typed, and whether a rule is at work on it.
  private var typed = -1
  private var assisting = false
  private val told = ArrayDeque<String>()
  private var fitted = -1
  // How much of the last line is free, as last told.
  private var room = -1
  // As written, with no Markdown drawn: a link's address in its card.
  private var plain = false
  private val field = Field(context)

  override val shouldUseAndroidLayout = true

  init {
    clipChildren = false
    clipToPadding = false
    addView(field, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
    field.addTextChangedListener(object : TextWatcher {
      override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) = Unit
      override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
        typed = if (before == 0 && count == 1) start else -1
      }

      override fun afterTextChanged(s: Editable) {
        // One character typed: a rule may make more of it (see Assist). What
        // it writes comes through here again, and is what is told.
        val at = typed
        typed = -1
        if (at in 0 until s.length && !applying && !assisting && !plain) {
          assisting = true
          val changed = Assist.typed(s, at)
          assisting = false
          if (changed) return
        }
        restyle(force = true)
        if (applying) return
        val text = s.toString()
        told.addLast(text)
        if (told.size > TOLD) told.removeFirst()
        onChangeText(mapOf("text" to text))
      }
    })
    field.setOnFocusChangeListener { _, focused ->
      restyle(force = true)
      onFocusChange(mapOf("focused" to focused))
    }
  }

  private fun dp(value: Float) =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, resources.displayMetrics)

  /** The note is this now. One it told of itself earlier is old, and ignored. */
  fun setValue(value: String) {
    val text = field.text ?: return
    val now = text.toString()
    if (value == now) return
    if (told.isNotEmpty() && told.last() != value && told.contains(value)) return
    // Only what differs is replaced, so the caret and the keyboard stay put.
    var head = 0
    val most = min(now.length, value.length)
    while (head < most && now[head] == value[head]) head++
    var tail = 0
    while (tail < most - head && now[now.length - 1 - tail] == value[value.length - 1 - tail]) tail++
    applying = true
    text.replace(head, now.length - tail, value, head, value.length - tail)
    applying = false
  }

  fun setLook(colors: Map<String, String>) {
    fun of(name: String, or: Int) = colors[name]?.let(Color::parseColor) ?: or
    look = Look(
      of("text", look.text), of("accent", look.accent), of("sign", look.sign),
      of("link", look.link), of("faint", look.faint), of("code", look.code), look.cross
    )
    field.setTextColor(look.text)
    field.setHintTextColor(look.faint)
    field.highlightColor = (look.link and 0x00FFFFFF) or 0x66000000
    restyle(force = true)
  }

  fun setFont(size: Float, line: Float) {
    field.setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
    val px = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, line, resources.displayMetrics)
    field.setLineSpacing(px - field.paint.getFontMetricsInt(null), 1f)
    restyle(force = true)
  }

  fun setPlaceholder(words: String?) {
    field.hint = words
  }

  fun setPlain(value: Boolean) {
    if (plain == value) return
    plain = value
    restyle(force = true)
  }

  fun setCross(value: Boolean) {
    if (look.cross == value) return
    look = look.copy(cross = value)
    restyle(force = true)
  }

  private val keyboard
    get() = context.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager

  fun focusField() {
    field.requestFocus()
    keyboard.showSoftInput(field, 0)
  }

  fun blurField() {
    keyboard.hideSoftInputFromWindow(field.windowToken, 0)
    field.clearFocus()
  }

  fun select(start: Int, end: Int) {
    val most = field.text?.length ?: 0
    field.setSelection(start.coerceIn(0, most), end.coerceIn(0, most))
  }

  /** Draws the note anew, if its text, or the lines you are in, changed. */
  private fun restyle(force: Boolean) {
    val text = field.text ?: return
    val from = if (field.isFocused) field.selectionStart else -1
    val to = if (field.isFocused) field.selectionEnd else -1
    val lines = lineOf(text, from) to lineOf(text, to)
    if (!force && lines == shown) return
    shown = lines
    val drawn = if (plain) {
      for (span in text.getSpans(0, text.length, Ours::class.java)) text.removeSpan(span)
      Drawn(emptyList(), emptyList(), emptyList())
    } else {
      Styler.style(text, from, to, look, dp(3f).toInt(), dp(9f).toInt())
    }
    boxes = drawn.boxes
    links = drawn.links
    codes = drawn.codes
    field.invalidate()
    post(::fit)
  }

  private fun lineOf(text: CharSequence, at: Int): Int {
    if (at < 0) return -1
    var line = 0
    for (i in 0 until min(at, text.length)) if (text[i] == '\n') line++
    return line
  }

  /** As high as the text is: told to React Native, which lays out around it. */
  private fun fit() {
    val wide = width
    if (wide == 0) return
    field.measure(
      MeasureSpec.makeMeasureSpec(wide, MeasureSpec.EXACTLY),
      MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
    )
    val high = field.measuredHeight
    field.layout(0, 0, wide, high)
    // The room after the last line's words: the notes put a section's
    // buttons there, when they fit.
    field.layout?.let { lines ->
      val free = ((wide - lines.getLineRight(lines.lineCount - 1)) / resources.displayMetrics.density).toInt()
      if (free != room) {
        room = free
        onRoom(mapOf("room" to free))
      }
    }
    if (high == fitted) return
    fitted = high
    shadowNodeProxy.setStyleSize(null, (high / resources.displayMetrics.density).toDouble())
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = fit()

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w != oldw) post(::fit)
    // Grown by a line: the caret may be under the keyboard now. What is
    // around it is laid out a moment after it is, and only then is there
    // room to scroll to: asked again once that has happened.
    if (h != oldh) {
      post { field.showCaret() }
      postDelayed({ field.showCaret() }, 60)
      postDelayed({ field.showCaret() }, 180)
    }
  }

  /** The field itself: no frame, no scrolling of its own, and boxes to tick. */
  private inner class Field(context: Context) : AppCompatEditText(context) {
    private var pressed: Box? = null
    private var followed: Link? = null
    // False while Android's own constructor runs, which moves the caret too.
    private var ready = false

    init {
      background = null
      setPadding(0, 0, 0, 0)
      gravity = Gravity.TOP or Gravity.START
      includeFontPadding = false
      inputType = InputType.TYPE_CLASS_TEXT or
        InputType.TYPE_TEXT_FLAG_MULTI_LINE or
        InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or
        InputType.TYPE_TEXT_FLAG_AUTO_CORRECT
      imeOptions = EditorInfo.IME_FLAG_NO_EXTRACT_UI
      isVerticalScrollBarEnabled = false
      overScrollMode = OVER_SCROLL_NEVER
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
      )
      typeface = try {
        Typeface.createFromAsset(context.assets, "fonts/IoskeleyMono.ttf")
      } catch (_: RuntimeException) {
        Typeface.MONOSPACE
      }
      // Pictures the keyboard pastes or sends (its clipboard, a GIF): each
      // is copied into the app, as it can only be read while this runs, and
      // told to the notes, which add it as any photo. Text goes on as usual.
      ViewCompat.setOnReceiveContentListener(
        this,
        arrayOf("image/*"),
        OnReceiveContentListener { _, payload ->
          val split = payload.partition { it.uri != null }
          val files = mutableListOf<Map<String, String>>()
          val clip = split.first?.clip
          for (i in 0 until (clip?.itemCount ?: 0)) {
            val uri = clip!!.getItemAt(i).uri ?: continue
            val type = context.contentResolver.getType(uri) ?: "image/png"
            val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(type) ?: "png"
            val name = "pasted-${System.currentTimeMillis()}-$i.$ext"
            val copy = File(context.cacheDir, name)
            try {
              context.contentResolver.openInputStream(uri)?.use { from ->
                copy.outputStream().use { to -> from.copyTo(to) }
              } ?: continue
            } catch (_: Exception) {
              continue
            }
            files.add(mapOf("uri" to "file://${copy.absolutePath}", "name" to name, "mimeType" to type))
          }
          if (files.isNotEmpty()) onPaste(mapOf("files" to files))
          split.second
        }
      )
      ready = true
    }

    private val ground = Paint(Paint.ANTI_ALIAS_FLAG)

    /** Under the words: the ground code stands on, as high as its letters. */
    override fun onDraw(canvas: Canvas) {
      val layout = layout
      if (layout != null && codes.isNotEmpty()) {
        val font = paint.fontMetricsInt
        val round = dp(4f)
        val length = layout.text.length
        ground.color = look.code
        canvas.save()
        canvas.translate(totalPaddingLeft.toFloat(), totalPaddingTop.toFloat())
        for (code in codes) {
          if (code.start > length || code.end > length) continue
          val first = layout.getLineForOffset(code.start)
          val last = layout.getLineForOffset(code.end)
          if (code.block) {
            canvas.drawRoundRect(
              0f, layout.getLineBaseline(first) + font.ascent - round,
              layout.width.toFloat(), layout.getLineBaseline(last) + font.descent + round,
              round, round, ground
            )
            continue
          }
          for (line in first..last) {
            val left = if (line == first) layout.getPrimaryHorizontal(code.start) else layout.getLineLeft(line)
            val right = if (line == last) layout.getPrimaryHorizontal(code.end) else layout.getLineRight(line)
            val base = layout.getLineBaseline(line)
            canvas.drawRoundRect(
              left - dp(2f), base + font.ascent - dp(1f), right + dp(2f), base + font.descent + dp(1f),
              round, round, ground
            )
          }
        }
        canvas.restore()
      }
      super.onDraw(canvas)
    }

    override fun onSelectionChanged(start: Int, end: Int) {
      super.onSelectionChanged(start, end)
      if (!ready) return
      // Not into a box: after it.
      val box = boxes.firstOrNull { start == end && start > it.start && start < it.end }
      if (box != null) return setSelection(box.end)
      restyle(force = false)
      onSelection(mapOf("start" to start, "end" to end))
    }

    private fun atStart() = selectionStart == 0 && selectionEnd == 0

    /** Backspace right after a task's box takes the whole box off, at once. */
    private fun dropBox(): Boolean {
      if (selectionStart != selectionEnd) return false
      val box = boxes.firstOrNull { it.end == selectionStart } ?: return false
      text?.delete(box.start, box.end)
      return true
    }

    /** Room is kept around the caret: not right at the keyboard's edge. */
    override fun requestRectangleOnScreen(rectangle: Rect, immediate: Boolean): Boolean {
      val roomy = Rect(rectangle)
      roomy.top -= dp(24f).toInt()
      roomy.bottom += dp(56f).toInt()
      return super.requestRectangleOnScreen(roomy, immediate)
    }

    fun showCaret() {
      if (isFocused && selectionEnd >= 0) bringPointIntoView(selectionEnd)
    }

    /** Backspace with nothing before it to take: told, to join the note above. */
    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
      if (keyCode == KeyEvent.KEYCODE_DEL && dropBox()) return true
      if (keyCode == KeyEvent.KEYCODE_DEL && atStart()) onKey(mapOf("key" to "Backspace"))
      return super.onKeyDown(keyCode, event)
    }

    override fun onCreateInputConnection(outAttrs: EditorInfo): InputConnection? {
      val own = super.onCreateInputConnection(outAttrs) ?: return null
      return object : InputConnectionWrapper(own, true) {
        override fun deleteSurroundingText(before: Int, after: Int): Boolean {
          if (before == 1 && after == 0 && dropBox()) return true
          if (before > 0 && atStart()) onKey(mapOf("key" to "Backspace"))
          return super.deleteSurroundingText(before, after)
        }

        override fun deleteSurroundingTextInCodePoints(before: Int, after: Int): Boolean {
          if (before == 1 && after == 0 && dropBox()) return true
          return super.deleteSurroundingTextInCodePoints(before, after)
        }
      }
    }

    /** The task whose box is under a finger. */
    private fun boxAt(event: MotionEvent): Box? {
      val layout = layout ?: return null
      val line = layout.getLineForVertical((event.y - totalPaddingTop + scrollY).toInt())
      val start = layout.getLineStart(line)
      val end = layout.getLineEnd(line)
      val box = boxes.firstOrNull { it.start in start until max(end, start + 1) } ?: return null
      val right = layout.getPrimaryHorizontal(box.end) + totalPaddingLeft
      return if (event.x <= right + dp(6f)) box else null
    }

    /** The link under a finger, while the note isn't being written in. */
    private fun linkAt(event: MotionEvent): Link? {
      if (isFocused) return null
      val layout = layout ?: return null
      val line = layout.getLineForVertical((event.y - totalPaddingTop + scrollY).toInt())
      val x = event.x - totalPaddingLeft
      if (x < layout.getLineLeft(line) || x > layout.getLineRight(line)) return null
      val at = layout.getOffsetForHorizontal(line, x)
      return links.firstOrNull { at >= it.start && at < it.end }
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          pressed = boxAt(event)
          if (pressed != null) return true
          followed = linkAt(event)
          if (followed != null) return true
        }
        MotionEvent.ACTION_UP -> pressed?.let { box ->
          pressed = null
          if (boxAt(event)?.start == box.start)
            text?.replace(box.mark, box.mark + 1, if (box.checked) " " else "x")
          return true
        } ?: followed?.let { link ->
          followed = null
          if (linkAt(event)?.start == link.start) onOpenLink(mapOf("url" to link.url))
          return true
        }
        MotionEvent.ACTION_CANCEL -> {
          pressed = null
          followed = null
        }
        else -> if (pressed != null || followed != null) return true
      }
      return super.onTouchEvent(event)
    }
  }
}
