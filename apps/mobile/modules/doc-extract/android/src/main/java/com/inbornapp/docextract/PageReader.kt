package com.inbornapp.docextract

import android.graphics.Bitmap
import com.googlecode.tesseract.android.TessBaseAPI
import com.googlecode.tesseract.android.TessBaseAPI.PageIteratorLevel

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

private class Word(val text: String, val box: IntArray, val startsLine: Boolean)

/** What the reader found, with boxes as shares of the page, for joinRows. A line is cut at a wide gap: that is where the next cell of a table starts. */
internal fun textPieces(api: TessBaseAPI, width: Int, height: Int): List<Map<String, Any>> {
  val it = api.resultIterator ?: return emptyList()
  val words = ArrayList<Word>()
  it.begin()
  do {
    val text = it.getUTF8Text(PageIteratorLevel.RIL_WORD)?.trim().orEmpty()
    if (text.isNotEmpty()) words += Word(text, it.getBoundingBox(PageIteratorLevel.RIL_WORD), it.isAtBeginningOf(PageIteratorLevel.RIL_TEXTLINE))
  } while (it.next(PageIteratorLevel.RIL_WORD))
  it.delete()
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
    val left = p.minOf { w -> w.box[0] }
    val top = p.minOf { w -> w.box[1] }
    mapOf(
      "text" to p.joinToString(" ") { w -> w.text },
      "x" to left.toDouble() / width,
      "y" to top.toDouble() / height,
      "width" to (p.maxOf { w -> w.box[2] } - left).toDouble() / width,
      "height" to (p.maxOf { w -> w.box[3] } - top).toDouble() / height,
    )
  }
}
