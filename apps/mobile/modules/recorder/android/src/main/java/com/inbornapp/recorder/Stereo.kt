package com.inbornapp.recorder

import kotlin.math.exp
import kotlin.math.sqrt

/**
 * Two channels as one voice. Some cables and recorders write one side upside down, and adding such a pair leaves
 * silence. The two sides being each other's opposite gives it away, and then the right one is subtracted (as in Stereo.swift).
 */
internal class Stereo(rate: Int) {
  private val memory = MEMORY_SECONDS * rate
  private var left = 0.0
  private var right = 0.0
  private var both = 0.0
  private var flipped = false

  /** The share of left and right in the next piece, given as left and right in turn. */
  fun weights(samples: FloatArray): FloatArray {
    val fade = exp(-(samples.size / 2) / memory)
    left *= fade
    right *= fade
    both *= fade
    for (i in 0 until samples.size - 1 step 2) {
      val l = samples[i].toDouble()
      val r = samples[i + 1].toDouble()
      left += l * l
      right += r * r
      both += l * r
    }
    /* Silence gives NaN, which changes nothing. */
    val alike = both / sqrt(left * right)
    if (alike < OPPOSITE) flipped = true
    if (alike > 0) flipped = false
    return floatArrayOf(0.5f, if (flipped) -0.5f else 0.5f)
  }

  private companion object {
    const val MEMORY_SECONDS = 2.0
    const val OPPOSITE = -0.6
  }
}
