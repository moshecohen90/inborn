package com.inbornapp.recorder

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.sin

/** Streaming windowed-sinc conversion of mono samples to 16 kHz; a plain linear pick would fold music and hiss into the speech band. */
internal class Resampler(inRate: Int) {
  private val step = inRate.toDouble() / Wav.RATE
  private val cutoff = min(1.0, 1.0 / step) * 0.94
  private val half = (LOBES / cutoff).toInt() + 1
  private val table = FloatArray(half * STEPS + 2) { i ->
    val x = i.toDouble() / STEPS
    if (x >= half) 0f else ((if (x == 0.0) cutoff else sin(PI * cutoff * x) / (PI * x)) * (0.5 + 0.5 * cos(PI * x / half))).toFloat()
  }
  private var tail = FloatArray(half)
  private var pos = half.toDouble()

  fun push(input: FloatArray, count: Int): ShortArray {
    val all = FloatArray(tail.size + count)
    tail.copyInto(all)
    input.copyInto(all, tail.size, 0, count)
    val out = ShortArray(((all.size - pos) / step).toInt().coerceAtLeast(0) + 1)
    var n = 0
    while (pos + half < all.size) {
      val centre = floor(pos).toInt()
      val frac = pos - centre
      var sum = 0f
      for (i in centre - half + 1..centre + half) {
        val d = i - centre - frac
        sum += all[i] * table[((if (d < 0) -d else d) * STEPS).toInt()]
      }
      out[n++] = (sum * 32767f).toInt().coerceIn(-32768, 32767).toShort()
      pos += step
    }
    val drop = (floor(pos).toInt() - half).coerceIn(0, all.size)
    tail = all.copyOfRange(drop, all.size)
    pos -= drop
    return out.copyOf(n)
  }

  /** The last half-window of the file. */
  fun flush(): ShortArray = push(FloatArray(half), half)

  private companion object {
    const val LOBES = 12.0
    const val STEPS = 256
  }
}
