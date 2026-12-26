package com.inbornapp.recorder

import android.system.Os
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** 16 kHz mono PCM16 WAV: what the speech models read, and a file whose audio survives a crash at any byte. */
internal object Wav {
  const val RATE = 16_000
  const val HEADER = 44
  const val BYTES_PER_MS = RATE * 2 / 1000

  fun header(dataBytes: Long): ByteArray {
    val size = dataBytes.coerceAtMost(0xFFFFFFFFL - HEADER).toInt()
    return ByteBuffer.allocate(HEADER).order(ByteOrder.LITTLE_ENDIAN)
      .put("RIFF".toByteArray()).putInt(size + HEADER - 8).put("WAVEfmt ".toByteArray())
      .putInt(16).putShort(1).putShort(1).putInt(RATE).putInt(RATE * 2).putShort(2).putShort(16)
      .put("data".toByteArray()).putInt(size).array()
  }

  /**
   * The length on disk, not the header's: a recording cut by a crash still carries the header it was opened with.
   * Throws when the disk does not answer (`File.length` says 0), so a recording never passes for an empty one.
   */
  fun dataBytes(file: File): Long = ((Os.stat(file.path).st_size - HEADER).coerceAtLeast(0)) and 1L.inv()

  fun durationMs(file: File): Long = dataBytes(file) / BYTES_PER_MS

  fun seal(file: File) {
    val header = header(dataBytes(file))
    RandomAccessFile(file, "rw").use { it.write(header) }
  }

  fun read(file: File, fromMs: Long, toMs: Long): ShortArray {
    val total = dataBytes(file)
    val start = (fromMs * BYTES_PER_MS).coerceIn(0, total)
    val end = (toMs * BYTES_PER_MS).coerceIn(start, total)
    val bytes = ByteArray((end - start).toInt())
    RandomAccessFile(file, "r").use {
      it.seek(HEADER + start)
      it.readFully(bytes)
    }
    val out = ShortArray(bytes.size / 2)
    ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(out)
    return out
  }

  fun write(file: File, samples: ShortArray, count: Int) {
    val body = ByteBuffer.allocate(count * 2).order(ByteOrder.LITTLE_ENDIAN)
    body.asShortBuffer().put(samples, 0, count)
    file.outputStream().use {
      it.write(header(count * 2L))
      it.write(body.array())
    }
  }
}
