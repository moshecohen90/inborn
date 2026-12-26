package com.inbornapp.docextract

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import com.googlecode.tesseract.android.TessBaseAPI
import com.googlecode.tesseract.android.TessBaseAPI.PageIteratorLevel
import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.cos
import kotlin.math.sin

/** The light of the paper around each point, taken out. Tesseract sets one threshold for the whole page, and a shadow or some grain makes it drop most words. */
internal fun evenLight(src: Bitmap): Bitmap {
  val w = src.width
  val h = src.height
  val reach = w / 32
  val grey = ByteArray(w * h)
  val line = IntArray(w)
  for (y in 0 until h) {
    src.getPixels(line, 0, w, 0, y, w, 1)
    for (x in 0 until w) grey[y * w + x] = (((line[x] shr 16 and 255) + (line[x] shr 8 and 255) + (line[x] and 255)) / 3).toByte()
  }
  val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
  val column = IntArray(w)
  fun add(y: Int, sign: Int) {
    for (x in 0 until w) column[x] += sign * (grey[y * w + x].toInt() and 255)
  }
  for (y in 0 until minOf(reach, h)) add(y, 1)
  for (y in 0 until h) {
    if (y + reach < h) add(y + reach, 1)
    if (y - reach - 1 >= 0) add(y - reach - 1, -1)
    val rows = minOf(h, y + reach + 1) - maxOf(0, y - reach)
    var sum = 0
    for (x in 0 until minOf(reach, w)) sum += column[x]
    for (x in 0 until w) {
      if (x + reach < w) sum += column[x + reach]
      if (x - reach - 1 >= 0) sum -= column[x - reach - 1]
      val mean = maxOf(1f, sum.toFloat() / (rows * (minOf(w, x + reach + 1) - maxOf(0, x - reach))))
      val v = (((grey[y * w + x].toInt() and 255) / mean - 0.4f) / 0.5f * 255f).toInt().coerceIn(0, 255)
      line[x] = (255 shl 24) or (v shl 16) or (v shl 8) or v
    }
    out.setPixels(line, 0, w, 0, y, w, 1)
  }
  return out
}

internal class Word(val text: String, val box: IntArray, val startsLine: Boolean) {
  val x = (box[0] + box[2]) / 2.0
  val y = (box[1] + box[3]) / 2.0
}

/** One reading of a photo. `leaned`: how many degrees the photo leans clockwise and was turned back by before this reading. */
internal class PageReading(val text: String, val confidence: Double, private val words: List<Word>, read: Bitmap, photo: Bitmap, private val leaned: Double) {
  private val across = photo.width.toDouble()
  private val down = photo.height.toDouble()
  private val left = (read.width - photo.width) / 2.0
  private val top = (read.height - photo.height) / 2.0

  val found = words.sumOf { it.text.length }

  /** How many degrees the printed lines lean clockwise; 0 when too few of them are long enough to tell. */
  fun lean(): Double {
    val slopes = lines().filter { it.size >= 3 }.map { line ->
      val x = line.map { it.x }.average()
      val y = line.map { it.y }.average()
      line.sumOf { (it.x - x) * (it.y - y) } / maxOf(1.0, line.sumOf { (it.x - x) * (it.x - x) })
    }.sorted()
    return if (slopes.size < 3) 0.0 else Math.toDegrees(atan(slopes[slopes.size / 2]))
  }

  private fun lines(): List<List<Word>> {
    val lines = ArrayList<MutableList<Word>>()
    for (word in words) if (word.startsLine || lines.isEmpty()) lines += mutableListOf(word) else lines.last() += word
    return lines
  }

  /** For joinRows: boxes on the straight page, as shares of the photo, around the photo's own centre. A line is cut at a wide gap: that is where the next cell of a table starts. */
  fun pieces(): List<Map<String, Any>> {
    if (words.isEmpty()) return emptyList()
    val size = words.map { w -> w.box[3] - w.box[1] }.sorted()[words.size / 2]
    val pieces = ArrayList<MutableList<Word>>()
    for (word in words) {
      /* A column of single digits read as one upright word. */
      if (word.box[3] - word.box[1] > size * 4) continue
      val last = pieces.lastOrNull()?.last()
      val gap = if (last == null) 0 else maxOf(word.box[0] - last.box[2], last.box[0] - word.box[2])
      if (last == null || word.startsLine || gap > size * 1.5) pieces += mutableListOf(word) else pieces.last() += word
    }
    return pieces.map { p ->
      val x = p.minOf { w -> w.box[0] }
      val y = p.minOf { w -> w.box[1] }
      mapOf(
        "text" to p.joinToString(" ") { w -> w.text },
        "x" to (x - left) / across,
        "y" to (y - top) / down,
        "width" to (p.maxOf { w -> w.box[2] } - x) / across,
        "height" to (p.maxOf { w -> w.box[3] } - y) / down,
        "lean" to leaned,
      )
    }
  }
}

private fun readAs(api: TessBaseAPI, page: Bitmap, photo: Bitmap, leaned: Double): PageReading {
  api.setImage(page)
  val text = api.utF8Text ?: ""
  val words = ArrayList<Word>()
  api.resultIterator?.let {
    it.begin()
    do {
      val word = it.getUTF8Text(PageIteratorLevel.RIL_WORD)?.trim().orEmpty()
      if (word.isNotEmpty()) words += Word(word, it.getBoundingBox(PageIteratorLevel.RIL_WORD), it.isAtBeginningOf(PageIteratorLevel.RIL_TEXTLINE))
    } while (it.next(PageIteratorLevel.RIL_WORD))
    it.delete()
  }
  return PageReading(text, api.meanConfidence() / 100.0, words, page, photo, leaned).also { api.clear() }
}

private fun turnedBack(photo: Bitmap, lean: Double): Bitmap {
  val angle = Math.toRadians(abs(lean))
  val w = (photo.width * cos(angle) + photo.height * sin(angle)).toInt()
  val h = (photo.height * cos(angle) + photo.width * sin(angle)).toInt()
  val out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
  Canvas(out).apply {
    drawColor(Color.WHITE)
    rotate(-lean.toFloat(), w / 2f, h / 2f)
    drawBitmap(photo, (w - photo.width) / 2f, (h - photo.height) / 2f, Paint(Paint.FILTER_BITMAP_FLAG))
  }
  return out
}

/** Beyond this the reader starts to drop words, and at five degrees it drops most of them without a sign. */
private const val STRAIGHT = 1.0

internal fun readPhoto(api: TessBaseAPI, photo: Bitmap): PageReading {
  val first = readAs(api, photo, photo, 0.0)
  val lean = first.lean()
  if (abs(lean) < STRAIGHT) return first
  val straight = turnedBack(photo, lean)
  val second = readAs(api, straight, photo, lean)
  straight.recycle()
  return if (second.found >= first.found) second else first
}
