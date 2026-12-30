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

/** What evenLight leaves dark on a page. */
private const val INK = 160

/**
 * The edge of the sheet itself and what lies behind it, painted white: it runs into the first letters of the lines and takes them along.
 * Told from print by its shape: it goes down more than half the photo, is hollow, and most of its strokes are broad. A printed frame is
 * thin, and a dark band with words on it is solid.
 */
internal fun unframed(page: Bitmap): Bitmap {
  val w = page.width
  val h = page.height
  val line = IntArray(w)
  /* The dark strokes of each row, and for each one a stroke further up that it touches. */
  val rows = IntArray(h + 1)
  var from = IntArray(h * 32)
  var to = IntArray(h * 32)
  var above = IntArray(h * 32)
  var count = 0
  fun first(stroke: Int): Int {
    var i = stroke
    while (above[i] != i) {
      above[i] = above[above[i]]
      i = above[i]
    }
    return i
  }
  for (y in 0 until h) {
    page.getPixels(line, 0, w, 0, y, w, 1)
    rows[y] = count
    var near = if (y == 0) 0 else rows[y - 1]
    var x = 0
    while (x < w) {
      if ((line[x] and 255) >= INK) {
        x++
        continue
      }
      if (count == from.size) {
        from = from.copyOf(count * 2)
        to = to.copyOf(count * 2)
        above = above.copyOf(count * 2)
      }
      from[count] = x
      while (x < w && (line[x] and 255) < INK) x++
      to[count] = x
      above[count] = count
      while (near < rows[y] && to[near] <= from[count]) near++
      var other = near
      while (other < rows[y] && from[other] < x) {
        val a = first(other)
        val b = first(count)
        above[maxOf(a, b)] = minOf(a, b)
        other++
      }
      count++
    }
  }
  rows[h] = count

  val top = IntArray(count)
  val bottom = IntArray(count)
  for (y in 0 until h) for (i in rows[y] until rows[y + 1]) {
    if (above[i] == i) top[i] = y
    bottom[first(i)] = y
  }
  class Shape {
    var left = w
    var right = 0
    var ink = 0
    var strokes = 0
    var broad = 0
  }
  val tall = HashMap<Int, Shape>()
  for (i in 0 until count) if (above[i] == i && (bottom[i] - top[i] + 1) * 2 > h) tall[i] = Shape()
  if (tall.isEmpty()) return page
  for (i in 0 until count) tall[first(i)]?.let {
    it.left = minOf(it.left, from[i])
    it.right = maxOf(it.right, to[i])
    it.ink += to[i] - from[i]
    it.strokes++
    if ((to[i] - from[i]) * 100 >= w) it.broad++
  }
  val edges = tall.filter { (i, it) -> it.ink * 2.0 < (it.right - it.left).toDouble() * (bottom[i] - top[i] + 1) && it.broad >= it.strokes * 0.6 }.keys
  line.fill(Color.WHITE)
  for (y in 0 until h) for (i in rows[y] until rows[y + 1]) {
    if (first(i) in edges) page.setPixels(line, 0, w, from[i], y, to[i] - from[i], 1)
  }
  return page
}

/** `sure`: 0 to 100. `spaced`: a space is printed before it; Japanese and Chinese words have none. */
internal class Word(val text: String, val box: IntArray, val sure: Float, val startsParagraph: Boolean, val startsLine: Boolean, val spaced: Boolean) {
  val x = (box[0] + box[2]) / 2.0
  val y = (box[1] + box[3]) / 2.0

  /** Whether the two were read from the same print. */
  fun covers(other: Word): Boolean {
    val wide = minOf(box[2], other.box[2]) - maxOf(box[0], other.box[0])
    val high = minOf(box[3], other.box[3]) - maxOf(box[1], other.box[1])
    return wide > 0.3 * minOf(box[2] - box[0], other.box[2] - other.box[0]) && high > 0.4 * minOf(box[3] - box[1], other.box[3] - other.box[1])
  }
}

private fun List<Word>.sure(): Double = sumOf { it.sure.toDouble() * it.text.length } / sumOf { it.text.length }

private fun List<Word>.joined(): String =
  withIndex().joinToString("") { (i, w) -> (if (i == 0) "" else if (w.startsParagraph) "\n\n" else if (w.startsLine) "\n" else if (w.spaced) " " else "") + w.text }

private val SUM = Regex("(?<![\\d,.])\\d{1,3}(?:,\\d{3})+")

private fun commasMayLack(word: String) = word.length > 4 && word.take(5).all { it in '0'..'9' }

/** Beside Korean print a thousands comma can pass for a digit, and "3,000" becomes 33000. `seen` is what the English reader makes of the same word. */
internal fun commasBack(own: String, seen: String): String {
  val digits = own.takeWhile { it in '0'..'9' }
  val sum = SUM.findAll(seen).map { it.value }.firstOrNull { it.length == digits.length && it.indices.all { i -> it[i] == ',' || it[i] == digits[i] } }
  return if (sum == null) own else sum + own.drop(digits.length)
}

/** The words of `own`, and in place of those that `other` read more surely, its words. */
private fun surer(own: List<Word>, other: List<Word>): List<Word> {
  val words = ArrayList<Word>()
  val done = BooleanArray(own.size)
  for (start in own.indices) {
    if (done[start]) continue
    val ours = sortedSetOf(start)
    val theirs = sortedSetOf<Int>()
    do {
      val more = other.indices.filter { it !in theirs && ours.any { i -> own[i].covers(other[it]) } }
      theirs += more
      val back = own.indices.filter { !done[it] && it !in ours && theirs.any { j -> own[it].covers(other[j]) } }
      ours += back
    } while (back.isNotEmpty())
    for (i in ours) done[i] = true
    val a = ours.map { own[it] }
    val b = theirs.map { other[it] }
    if (b.isEmpty() || b.sure() <= a.sure()) words += a
    else words += b.mapIndexed { i, it ->
      val first = i == 0
      Word(it.text, it.box, it.sure, first && a[0].startsParagraph, first && a[0].startsLine, if (!it.startsLine) it.spaced else !first || a[0].spaced)
    }
  }
  return words
}

/** Where a page that was read lies on its photo. `leaned`: how many degrees the photo leans clockwise and was turned back by before the reading. */
internal class Place(read: Bitmap, photo: Bitmap, val leaned: Double) {
  val across = photo.width.toDouble()
  val down = photo.height.toDouble()
  val left = (read.width - photo.width) / 2.0
  val top = (read.height - photo.height) / 2.0
}

/** One reading of a photo. */
internal class PageReading(val text: String, val confidence: Double, private val words: List<Word>, private val place: Place) {
  val found = words.sumOf { it.text.length }

  fun with(other: PageReading): PageReading {
    if (words.isEmpty()) return other
    val both = surer(words, other.words)
    return PageReading(both.joined(), both.map { it.sure }.average() / 100, both, place)
  }

  /** The long numbers without a comma, each looked at once more by a reader of numbers. */
  fun withCommas(page: Bitmap, numbers: () -> TessBaseAPI): PageReading {
    if (words.none { commasMayLack(it.text) }) return this
    val api = numbers()
    api.setImage(page)
    val better = words.map { w ->
      if (!commasMayLack(w.text)) return@map w
      val (left, top, right, bottom) = w.box
      val room = (bottom - top) * 35 / 100
      val x = maxOf(0, left - room)
      val y = maxOf(0, top - room)
      api.setRectangle(x, y, minOf(page.width, right + room) - x, minOf(page.height, bottom + room) - y)
      Word(commasBack(w.text, api.utF8Text ?: ""), w.box, w.sure, w.startsParagraph, w.startsLine, w.spaced)
    }
    api.recycle()
    return PageReading(better.joined(), confidence, better, place)
  }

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
      if (word.box[3] - word.box[1] > size * 4) {
        /* A ruled line passes for an "l". A column of digits read as one upright word fits no row, and a table must not lose it: the page stays as it was read. */
        if (word.text.count { it.isLetterOrDigit() } < 2) continue
        return emptyList()
      }
      val last = pieces.lastOrNull()?.last()
      val gap = if (last == null) 0 else maxOf(word.box[0] - last.box[2], last.box[0] - word.box[2])
      if (last == null || word.startsLine || gap > size * 1.5) pieces += mutableListOf(word) else pieces.last() += word
    }
    return pieces.map { p ->
      val x = p.minOf { w -> w.box[0] }
      val y = p.minOf { w -> w.box[1] }
      mapOf(
        "text" to p.withIndex().joinToString("") { (i, w) -> if (i > 0 && w.spaced) " " + w.text else w.text },
        "x" to (x - place.left) / place.across,
        "y" to (y - place.top) / place.down,
        "width" to (p.maxOf { w -> w.box[2] } - x) / place.across,
        "height" to (p.maxOf { w -> w.box[3] } - y) / place.down,
        "lean" to place.leaned,
      )
    }
  }
}

private fun readAs(api: TessBaseAPI, page: Bitmap, place: Place): PageReading {
  api.setImage(page)
  val text = api.utF8Text ?: ""
  val words = ArrayList<Word>()
  api.resultIterator?.let {
    it.begin()
    var line = ""
    var at = 0
    do {
      val startsLine = it.isAtBeginningOf(PageIteratorLevel.RIL_TEXTLINE)
      if (startsLine) {
        line = it.getUTF8Text(PageIteratorLevel.RIL_TEXTLINE).orEmpty()
        at = 0
      }
      val word = it.getUTF8Text(PageIteratorLevel.RIL_WORD)?.trim().orEmpty()
      if (word.isEmpty()) continue
      val here = line.indexOf(word, at)
      val spaced = here < 0 || line.substring(at, here).any { c -> c.isWhitespace() }
      if (here >= 0) at = here + word.length
      words += Word(word, it.getBoundingBox(PageIteratorLevel.RIL_WORD), it.confidence(PageIteratorLevel.RIL_WORD), it.isAtBeginningOf(PageIteratorLevel.RIL_PARA), startsLine, spaced)
    } while (it.next(PageIteratorLevel.RIL_WORD))
    it.delete()
  }
  return PageReading(text, api.meanConfidence() / 100.0, words, place).also { api.clear() }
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

/** Every reader after the first one reads the same page again, and the surer of the two is kept word by word. `numbers`: for a language whose reader takes a comma for a digit. */
internal fun readPhoto(readers: List<TessBaseAPI>, photo: Bitmap, numbers: (() -> TessBaseAPI)? = null): PageReading {
  var page = photo
  var place = Place(photo, photo, 0.0)
  var read = readAs(readers[0], page, place)
  val lean = read.lean()
  if (abs(lean) >= STRAIGHT) {
    val straight = turnedBack(photo, lean)
    val there = Place(straight, photo, lean)
    val again = readAs(readers[0], straight, there)
    if (again.found >= read.found) {
      page = straight
      place = there
      read = again
    } else straight.recycle()
  }
  for (reader in readers.drop(1)) read = read.with(readAs(reader, page, place))
  if (numbers != null) read = read.withCommas(page, numbers)
  if (page !== photo) page.recycle()
  return read
}
