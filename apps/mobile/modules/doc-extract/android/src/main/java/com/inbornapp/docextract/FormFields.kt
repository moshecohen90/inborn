package com.inbornapp.docextract

import android.graphics.Canvas
import android.graphics.Paint
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import com.tom_roush.pdfbox.cos.COSArray
import com.tom_roush.pdfbox.cos.COSBase
import com.tom_roush.pdfbox.cos.COSDictionary
import com.tom_roush.pdfbox.cos.COSName
import com.tom_roush.pdfbox.cos.COSNumber
import com.tom_roush.pdfbox.cos.COSStream
import com.tom_roush.pdfbox.cos.COSString
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.PDPage
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction

/**
 * What people filled into a PDF: the fields of its form and the notes typed over a page. They are read off the page's own
 * annotations and not off the form's list of fields, which a damaged file or one put together from two leaves incomplete.
 */
internal object FormFields {
  private const val READ_ONLY = 1
  private const val MULTILINE = 1 shl 12
  private const val PASSWORD = 1 shl 13
  private const val RADIO = 1 shl 15
  private const val PUSH_BUTTON = 1 shl 16
  private const val FILE_SELECT = 1 shl 20
  private const val COMB = 1 shl 24
  private const val HIDDEN = 1 shl 1
  private const val NO_VIEW = 1 shl 5

  private val MAX_LEN = COSName.getPDFName("MaxLen")
  /** The code printed in the margin of an official form is written by the form itself, for a machine. */
  private val BARCODE = Regex("bar ?code|pdf417", RegexOption.IGNORE_CASE)
  private val FONT_SIZE = Regex("([\\d.]+)\\s+Tf")

  /* A damaged file can name a field as its own parent. */
  private const val DEEPEST = 12

  /** A place on the page as it is shown, in shares of it from the top left. */
  class Place(val x: Double, val y: Double, val width: Double, val height: Double)

  class Field(
    val kind: String,
    val value: String,
    val on: Boolean,
    val options: List<Pair<String, String>>,
    val label: String,
    val multiline: Boolean,
    val place: Place,
    /** Holds only what the form came with. */
    private val untouched: Boolean,
    val source: COSDictionary,
  ) {
    val filled: Boolean get() = !untouched && (on || value.isNotEmpty())

    /** The file may keep "02" for "Married". */
    val shown: String get() = value.split("\n").joinToString(if (kind == "choice") ", " else "\n") { v -> options.find { it.first == v }?.second ?: v }

    fun map(): Map<String, Any> = buildMap {
      putAll(place.map())
      put("kind", kind)
      put("value", value)
      put("label", label)
      put("multiline", multiline)
      if (kind == "tick") put("on", on)
      if (options.isNotEmpty()) put("options", options.map { mapOf("value" to it.first, "text" to it.second) })
    }
  }

  private fun Place.map(): Map<String, Any> = mapOf("x" to x, "y" to y, "width" to width, "height" to height)

  /** A form that keeps its pages in Adobe's own format shows nothing but "please wait" anywhere else. */
  fun onlyForAdobe(doc: PDDocument): Boolean {
    val catalog = doc.documentCatalog.cosObject
    if (!catalog.getBoolean(COSName.getPDFName("NeedsRendering"), false)) return false
    val form = catalog.getDictionaryObject(COSName.ACRO_FORM) as? COSDictionary ?: return false
    return form.getDictionaryObject(COSName.getPDFName("XFA")) != null && doc.pages.none { fields(it).isNotEmpty() }
  }

  fun isFilled(doc: PDDocument): Boolean = doc.pages.any { page -> fields(page).any { it.filled } }

  fun fields(page: PDPage): List<Field> {
    val annotations = page.cosObject.getDictionaryObject(COSName.ANNOTS) as? COSArray ?: return emptyList()
    return (0 until annotations.size()).mapNotNull { i -> (annotations.getObject(i) as? COSDictionary)?.let { field(page, it) } }
  }

  private fun field(page: PDPage, d: COSDictionary): Field? {
    if (d.getInt(COSName.F, 0) and (HIDDEN or NO_VIEW) != 0) return null
    val place = place(page, d) ?: return null
    val kind = d.getCOSName(COSName.SUBTYPE)?.name
    if (kind == "FreeText") {
      val note = text(d.getDictionaryObject(COSName.CONTENTS))
      return if (note.isEmpty()) null else Field("text", note, false, emptyList(), "", true, place, false, d)
    }
    if (kind != "Widget") return null
    val bits = (inherited(d, COSName.FF) as? COSNumber)?.intValue() ?: 0
    val label = text(inherited(d, COSName.TU))
    val kept = inherited(d, COSName.V)
    val given = inherited(d, COSName.DV)
    return when ((inherited(d, COSName.FT) as? COSName)?.name) {
      "Btn" -> {
        if (bits and PUSH_BUTTON != 0) return null
        val state = d.getCOSName(COSName.AS)?.name ?: (kept as? COSName)?.name ?: "Off"
        Field("tick", "", state != "Off" && state.isNotEmpty(), emptyList(), label, false, place, (given as? COSName)?.name == state, d)
      }
      "Tx" -> {
        if (bits and (PASSWORD or FILE_SELECT) != 0) return null
        if (bits and READ_ONLY != 0 && BARCODE.containsMatchIn(label + "\n" + text(inherited(d, COSName.T)))) return null
        val value = text(kept)
        Field("text", value, false, emptyList(), label, bits and MULTILINE != 0, place, given != null && text(given) == value, d)
      }
      "Ch" -> {
        val value = text(kept)
        Field("choice", value, false, options(inherited(d, COSName.OPT)), label, false, place, given != null && text(given) == value, d)
      }
      else -> null
    }
  }

  private fun inherited(start: COSDictionary, key: COSName): COSBase? {
    var d: COSDictionary? = start
    repeat(DEEPEST) {
      val at = d ?: return null
      at.getDictionaryObject(key)?.let { return it }
      d = at.getDictionaryObject(COSName.PARENT) as? COSDictionary
    }
    return null
  }

  /** A value is a string, a stream when it is long, or a list when several options were chosen. */
  private fun text(o: COSBase?): String = when (o) {
    is COSString -> tidy(if (o.bytes.startsWith(UTF8)) String(o.bytes, Charsets.UTF_8) else o.string)
    is COSName -> tidy(o.name)
    is COSStream -> tidy(runCatching { decoded(o.createInputStream().use { it.readBytes() }) }.getOrDefault(""))
    is COSArray -> (0 until o.size()).map { text(o.getObject(it)) }.filter { it.isNotEmpty() }.joinToString("\n")
    else -> ""
  }

  private val UTF8 = byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte())

  private fun ByteArray.startsWith(start: ByteArray) = size >= start.size && start.indices.all { this[it] == start[it] }

  private fun decoded(bytes: ByteArray): String {
    val strict = Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
    return runCatching { strict.decode(ByteBuffer.wrap(bytes)).toString() }.getOrElse { COSString(bytes).string }
  }

  private fun tidy(s: String): String = s.replace("\u0000", "").replace("\uFEFF", "").trim()

  /** Each option is its text alone, or what the file keeps with what the person reads. */
  private fun options(o: COSBase?): List<Pair<String, String>> =
    (o as? COSArray)?.let { list ->
      (0 until list.size()).mapNotNull { i ->
        (list.getObject(i) as? COSArray)?.takeIf { it.size() > 1 }?.let { text(it.getObject(0)) to text(it.getObject(1)) }
      }
    } ?: emptyList()

  private fun place(page: PDPage, d: COSDictionary): Place? {
    val rect = d.getDictionaryObject(COSName.RECT) as? COSArray ?: return null
    val n = (0 until rect.size()).mapNotNull { (rect.getObject(it) as? COSNumber)?.floatValue()?.toDouble() }
    val sheet = page.cropBox
    if (n.size != 4 || n[0] == n[2] || n[1] == n[3] || sheet.width <= 0 || sheet.height <= 0) return null
    val left = (minOf(n[0], n[2]) - sheet.lowerLeftX) / sheet.width
    val right = (maxOf(n[0], n[2]) - sheet.lowerLeftX) / sheet.width
    val top = (sheet.upperRightY - maxOf(n[1], n[3])) / sheet.height
    val bottom = (sheet.upperRightY - minOf(n[1], n[3])) / sheet.height
    return when (((page.rotation % 360) + 360) % 360) {
      90 -> Place(1 - bottom, left, bottom - top, right - left)
      180 -> Place(1 - right, 1 - bottom, right - left, bottom - top)
      270 -> Place(top, 1 - right, bottom - top, right - left)
      else -> Place(left, top, right - left, bottom - top)
    }
  }

  /** The fields of a page with its printed lines word by word; null for a page that has none. */
  fun read(doc: PDDocument, index: Int): Map<String, Any>? {
    val fields = fields(doc.getPage(index))
    return if (fields.isEmpty()) null else mapOf("lines" to PrintedLines().read(doc, index), "fields" to fields.map { it.map() })
  }

  /**
   * Writes what was filled in on the picture of a page, which Android draws without it before version 15. The phone's own
   * letters are used and not the file's drawing of the value, which names fonts a phone does not have.
   */
  fun draw(page: PDPage, canvas: Canvas) {
    val point = canvas.height / (if (page.rotation % 180 == 0) page.cropBox.height else page.cropBox.width)
    for (f in fields(page)) if (f.on || f.value.isNotEmpty()) write(f, canvas, point)
  }

  private fun write(f: Field, canvas: Canvas, point: Float) {
    val width = (f.place.width * canvas.width).toFloat()
    val height = (f.place.height * canvas.height).toFloat()
    val bits = (inherited(f.source, COSName.FF) as? COSNumber)?.intValue() ?: 0
    val pen = TextPaint(Paint.ANTI_ALIAS_FLAG)
    canvas.save()
    canvas.translate((f.place.x * canvas.width).toFloat(), (f.place.y * canvas.height).toFloat())
    if (f.kind == "tick") {
      val half = minOf(width, height) * 0.27f
      canvas.translate(width / 2, height / 2)
      pen.strokeWidth = half * 0.35f
      if (bits and RADIO != 0) canvas.drawCircle(0f, 0f, half, pen)
      else {
        canvas.drawLine(-half, -half, half, half, pen)
        canvas.drawLine(-half, half, half, -half, pen)
      }
    } else {
      val asked = FONT_SIZE.find(text(inherited(f.source, COSName.DA)))?.groupValues?.get(1)?.toFloatOrNull()?.takeIf { it > 0 }
      pen.textSize = if (f.multiline) (asked ?: 10f) * point else minOf((asked ?: 12f) * point, height * 0.75f)
      val cells = if (bits and COMB != 0) (inherited(f.source, MAX_LEN) as? COSNumber)?.intValue() ?: 0 else 0
      if (cells > 0) {
        pen.textAlign = Paint.Align.CENTER
        for ((i, c) in f.shown.withIndex()) canvas.drawText(c.toString(), width / cells * (i + 0.5f), (height - pen.ascent() - pen.descent()) / 2, pen)
      } else {
        val text = f.shown
        val inside = width - 4 * point
        if (!f.multiline) pen.textSize *= minOf(1f, inside / maxOf(1f, pen.measureText(text)))
        val side = when ((inherited(f.source, COSName.Q) as? COSNumber)?.intValue()) {
          1 -> Layout.Alignment.ALIGN_CENTER
          2 -> Layout.Alignment.ALIGN_OPPOSITE
          else -> Layout.Alignment.ALIGN_NORMAL
        }
        val lines = StaticLayout.Builder.obtain(text, 0, text.length, pen, maxOf(1, inside.toInt() + 2)).setAlignment(side).setIncludePad(false).build()
        canvas.translate(2 * point, if (f.multiline) 2 * point else (height - lines.height) / 2)
        lines.draw(canvas)
      }
    }
    canvas.restore()
  }

  private class PrintedLines : PDFTextStripper() {
    private class Word(val text: String, val x: Float, val right: Float, val top: Float, val bottom: Float)

    private val lines = mutableListOf<Map<String, Any>>()
    private var words = mutableListOf<Word>()
    private var sheet = 1f to 1f

    fun read(doc: PDDocument, index: Int): List<Map<String, Any>> {
      startPage = index + 1
      endPage = index + 1
      sortByPosition = true
      val page = doc.getPage(index)
      sheet = if (page.rotation % 180 == 0) page.cropBox.width to page.cropBox.height else page.cropBox.height to page.cropBox.width
      getText(doc)
      endLine()
      return lines
    }

    /* What comes in one piece still holds the spaces that were typed as letters. */
    override fun writeString(text: String, textPositions: List<TextPosition>) {
      val groups = mutableListOf<MutableList<TextPosition>>()
      var open = false
      for (p in textPositions) {
        if (p.unicode.isNullOrBlank()) open = false
        else {
          if (!open) groups.add(mutableListOf())
          groups.last().add(p)
          open = true
        }
      }
      var parts = text.split(Regex("\\s+")).filter { it.isNotEmpty() }
      if (parts.size != groups.size) parts = groups.map { g -> g.joinToString("") { it.unicode } }
      /* The letters stand from left to right, the words of Hebrew and Arabic are given from right to left. */
      val first = text.firstOrNull { it.isLetter() }
      val order = if (first != null && Character.getDirectionality(first) in RIGHT_TO_LEFT) groups.asReversed() else groups
      for ((part, g) in parts.zip(order)) words.add(word(part, g))
    }

    override fun writeLineSeparator() = endLine()

    private fun word(text: String, letters: List<TextPosition>): Word {
      val base = letters.maxOf { it.y }
      val tall = letters.maxOf { it.height }
      /* The size of a font drawn by the file itself says nothing about its letters. */
      val size = letters.maxOf { it.fontSizeInPt }.takeIf { it > tall * 0.8f && it < tall * 4 } ?: (tall * 1.4f)
      return Word(text, letters.minOf { it.x }, letters.maxOf { it.x + it.width }, base - size * 0.9f, base + size * 0.22f)
    }

    private fun endLine() {
      if (words.isEmpty()) return
      val (width, height) = sheet
      val x = words.minOf { it.x }
      val top = words.minOf { it.top }
      lines.add(
        mapOf(
          "text" to words.joinToString(" ") { it.text },
          "x" to (x / width).toDouble(),
          "y" to (top / height).toDouble(),
          "width" to ((words.maxOf { it.right } - x) / width).toDouble(),
          "height" to ((words.maxOf { it.bottom } - top) / height).toDouble(),
          "words" to words.map { mapOf("text" to it.text, "x" to (it.x / width).toDouble(), "width" to ((it.right - it.x) / width).toDouble()) },
        ),
      )
      words = mutableListOf()
    }
  }

  private val RIGHT_TO_LEFT = setOf(Character.DIRECTIONALITY_RIGHT_TO_LEFT, Character.DIRECTIONALITY_RIGHT_TO_LEFT_ARABIC)
}
