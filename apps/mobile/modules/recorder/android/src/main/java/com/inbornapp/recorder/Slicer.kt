package com.inbornapp.recorder

import java.io.File
import kotlin.math.log10
import kotlin.math.sqrt

/** Cuts a growing recording into pieces the speech model takes, at the quietest moment of the allowed window. */
internal object Slicer {
  /** `peakDb` is the loudest frame and no average, so a single quiet word is enough to raise it. */
  class Slice(val endMs: Long, val peakDb: Double)

  private const val FRAME_MS = 20
  private const val FRAME = Wav.RATE / 1000 * FRAME_MS
  /** 300 ms: long enough to be a pause between words, not the closure of a consonant. */
  private const val PAUSE_FRAMES = 15

  /** Null while the recording is still too short to choose a cut; `last` takes whatever is left. */
  fun cut(source: File, fromMs: Long, minMs: Long, maxMs: Long, last: Boolean, out: File): Slice? {
    val left = Wav.durationMs(source) - fromMs
    if (left <= 0 || (left < maxMs && !last)) return null
    val samples = Wav.read(source, fromMs, fromMs + maxMs)
    val levels = levels(samples)
    if (levels.isEmpty()) return null
    val keep = if (last && left <= maxMs) samples.size else quietest(levels, (minMs / FRAME_MS).toInt()) * FRAME
    Wav.write(out, samples, keep)
    return Slice(fromMs + keep * 1000L / Wav.RATE, levels.take(keep / FRAME).max())
  }

  private fun levels(samples: ShortArray): DoubleArray = DoubleArray(samples.size / FRAME) { f ->
    var sum = 0.0
    for (i in f * FRAME until (f + 1) * FRAME) sum += samples[i].toDouble() * samples[i]
    20 * log10(sqrt(sum / FRAME) / 32768 + 1e-6)
  }

  private fun quietest(levels: DoubleArray, first: Int): Int {
    var best = levels.size
    var bestSum = Double.MAX_VALUE
    for (i in first until levels.size - PAUSE_FRAMES) {
      var sum = 0.0
      for (j in i until i + PAUSE_FRAMES) sum += levels[j]
      if (sum <= bestSum) {
        bestSum = sum
        best = i + PAUSE_FRAMES / 2
      }
    }
    return best
  }

  /** Bars for the scrubber: the loudest frame of each of `count` equal parts, 0..1. */
  fun peaks(source: File, count: Int): List<Double> {
    val total = Wav.durationMs(source)
    if (total <= 0) return emptyList()
    return List(count) { i ->
      val from = total * i / count
      val part = Wav.read(source, from, (from + 2_000).coerceAtMost(total * (i + 1) / count + FRAME_MS))
      val top = levels(part).maxOrNull() ?: -60.0
      ((top + 55) / 45).coerceIn(0.0, 1.0)
    }
  }
}
