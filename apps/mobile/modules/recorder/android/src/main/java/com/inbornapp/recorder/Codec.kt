package com.inbornapp.recorder

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import java.io.File
import java.io.FileInputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** The system's own codecs, both ways: a finished recording to a small .m4a, and any audio or video file to speech-model input. */
internal object Codec {
  private const val WAIT_US = 10_000L
  private const val BITRATE = 48_000
  private const val SPACE_CHECK_BYTES = 4 * 1024 * 1024

  fun toM4a(wav: File, target: File) {
    val format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, Wav.RATE, 1).apply {
      setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
      setInteger(MediaFormat.KEY_BIT_RATE, BITRATE)
      setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16_384)
    }
    val part = File(target.path + ".part")
    val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
    val muxer = MediaMuxer(part.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    try {
      codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      codec.start()
      FileInputStream(wav).use { input ->
        input.skip(Wav.HEADER.toLong())
        val info = MediaCodec.BufferInfo()
        var track = -1
        var fed = 0L
        var ended = false
        while (true) {
          if (!ended) {
            val i = codec.dequeueInputBuffer(WAIT_US)
            if (i >= 0) {
              val buffer = codec.getInputBuffer(i)!!
              val chunk = ByteArray(minOf(buffer.capacity(), 8_192))
              val n = input.read(chunk)
              val at = fed / 2 * 1_000_000 / Wav.RATE
              if (n <= 0) {
                codec.queueInputBuffer(i, 0, 0, at, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                ended = true
              } else {
                buffer.put(chunk, 0, n)
                codec.queueInputBuffer(i, 0, n, at, 0)
                fed += n
              }
            }
          }
          val o = codec.dequeueOutputBuffer(info, WAIT_US)
          if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
            track = muxer.addTrack(codec.outputFormat)
            muxer.start()
          } else if (o >= 0) {
            if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) muxer.writeSampleData(track, codec.getOutputBuffer(o)!!, info)
            codec.releaseOutputBuffer(o, false)
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
          }
        }
      }
      muxer.stop()
    } catch (e: Exception) {
      part.delete()
      throw e
    } finally {
      codec.release()
      try { muxer.release() } catch (_: Exception) {}
    }
    if (!part.renameTo(target)) throw IllegalStateException("could not save ${target.name}")
  }

  /**
   * Throws "no-audio" for a file without a sound track, "cancelled" once `cancelled()` says so, and "space" before the
   * phone is so full that a recording beside it would end.
   */
  fun toWav(context: Context, source: Uri, target: File, cancelled: () -> Boolean, progress: (Double) -> Unit) {
    val tracks = voices(context, source)
    if (tracks.isEmpty()) throw IllegalStateException("no-audio")
    val more = File(target.path + ".voice")
    try {
      tracks.forEachIndexed { n, track ->
        val part = { p: Double -> progress((n + p) / tracks.size) }
        if (n == 0) return@forEachIndexed decode(context, source, track, target, cancelled, part)
        try {
          decode(context, source, track, more, cancelled, part)
        } catch (e: Exception) {
          if (e.message == "cancelled" || e.message == "space") throw e
          return@forEachIndexed
        }
        mix(more, target)
      }
    } catch (e: Exception) {
      target.delete()
      throw e
    } finally {
      more.delete()
    }
  }

  private fun open(context: Context, source: Uri) = MediaExtractor().apply {
    if (source.scheme == null || source.scheme == "file") setDataSource(source.path!!) else setDataSource(context, source, null)
  }

  /** A call recorder can keep each side on a track of its own; another language or another length is another version of the film. */
  private fun voices(context: Context, source: Uri): List<Int> {
    val extractor = open(context, source)
    try {
      val all = (0 until extractor.trackCount).filter { extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true }
      val first = extractor.getTrackFormat(all.firstOrNull() ?: return emptyList())
      fun tongue(f: MediaFormat) = f.getString(MediaFormat.KEY_LANGUAGE) ?: "und"
      fun length(f: MediaFormat) = if (f.containsKey(MediaFormat.KEY_DURATION)) f.getLong(MediaFormat.KEY_DURATION) else 0L
      return all.filter { t ->
        val f = extractor.getTrackFormat(t)
        t == all[0] || (tongue(f) == tongue(first) && kotlin.math.abs(length(f) - length(first)) <= maxOf(2_000_000L, length(first) / 20))
      }
    } finally {
      extractor.release()
    }
  }

  /** Adds one recording to another, sample by sample. */
  private fun mix(from: File, into: File) {
    RandomAccessFile(into, "rw").use { out ->
      from.inputStream().buffered(1 shl 16).use { input ->
        input.skip(Wav.HEADER.toLong())
        val add = ByteArray(1 shl 16)
        val own = ByteArray(1 shl 16)
        var at = Wav.HEADER.toLong()
        while (true) {
          var n = 0
          while (n < add.size) { val r = input.read(add, n, add.size - n); if (r <= 0) break; n += r }
          if (n <= 0) break
          own.fill(0)
          out.seek(at)
          var got = 0
          while (got < n) { val r = out.read(own, got, n - got); if (r <= 0) break; got += r }
          for (i in 0 until n - 1 step 2) {
            val sum = ((own[i + 1].toInt() shl 8) or (own[i].toInt() and 255)) + ((add[i + 1].toInt() shl 8) or (add[i].toInt() and 255))
            val s = sum.coerceIn(-32_768, 32_767)
            own[i] = s.toByte()
            own[i + 1] = (s shr 8).toByte()
          }
          out.seek(at)
          out.write(own, 0, n)
          at += n
        }
      }
    }
    Wav.seal(into)
  }

  private fun decode(context: Context, source: Uri, track: Int, target: File, cancelled: () -> Boolean, progress: (Double) -> Unit) {
    val extractor = open(context, source)
    var codec: MediaCodec? = null
    try {
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      val lengthUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
      val decoder = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
      codec = decoder
      decoder.configure(format, null, null, 0)
      decoder.start()
      target.outputStream().buffered(1 shl 16).use { out ->
        out.write(Wav.header(0))
        val info = MediaCodec.BufferInfo()
        var resampler: Resampler? = null
        var stereo: Stereo? = null
        var channels = 1
        var float = false
        var ended = false
        var reported = 0L
        var unchecked = SPACE_CHECK_BYTES
        fun emit(samples: ShortArray) {
          unchecked += samples.size * 2
          if (unchecked >= SPACE_CHECK_BYTES) {
            unchecked = 0
            if (target.parentFile!!.usableSpace < Recorder.START_FREE_BYTES) throw IllegalStateException("space")
          }
          val bytes = ByteArray(samples.size * 2)
          for (i in samples.indices) {
            bytes[i * 2] = samples[i].toInt().toByte()
            bytes[i * 2 + 1] = (samples[i].toInt() shr 8).toByte()
          }
          out.write(bytes)
        }
        while (true) {
          if (cancelled()) throw IllegalStateException("cancelled")
          if (!ended) {
            val i = decoder.dequeueInputBuffer(WAIT_US)
            if (i >= 0) {
              val n = extractor.readSampleData(decoder.getInputBuffer(i)!!, 0)
              if (n < 0) {
                decoder.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                ended = true
              } else {
                decoder.queueInputBuffer(i, 0, n, extractor.sampleTime, 0)
                extractor.advance()
              }
            }
          }
          val o = decoder.dequeueOutputBuffer(info, WAIT_US)
          if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
            val f = decoder.outputFormat
            channels = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            float = f.containsKey(MediaFormat.KEY_PCM_ENCODING) && f.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT
            val rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            resampler = Resampler(rate)
            stereo = Stereo(rate)
          } else if (o >= 0) {
            if (info.size > 0) {
              val buffer = decoder.getOutputBuffer(o)!!.order(ByteOrder.nativeOrder())
              buffer.position(info.offset).limit(info.offset + info.size)
              val mono = mono(buffer, channels, float, stereo!!)
              emit(resampler!!.push(mono, mono.size))
              if (lengthUs > 0 && info.presentationTimeUs - reported > 2_000_000) {
                reported = info.presentationTimeUs
                progress((reported.toDouble() / lengthUs).coerceIn(0.0, 1.0))
              }
            }
            decoder.releaseOutputBuffer(o, false)
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
          }
        }
        resampler?.let { emit(it.flush()) }
      }
      Wav.seal(target)
    } catch (e: Exception) {
      target.delete()
      throw e
    } finally {
      codec?.release()
      extractor.release()
    }
  }

  private fun mono(buffer: ByteBuffer, channels: Int, float: Boolean, stereo: Stereo): FloatArray {
    val all = if (float) {
      val f = buffer.asFloatBuffer()
      FloatArray(f.remaining()) { f.get(it) }
    } else {
      val p = buffer.asShortBuffer()
      FloatArray(p.remaining()) { p.get(it) / 32768f }
    }
    val w = if (channels == 2) stereo.weights(all) else weights(channels)
    return FloatArray(all.size / channels) { i -> var s = 0f; for (c in 0 until channels) s += all[i * channels + c] * w[c]; s }
  }

  /** Left, right, centre, bass, surrounds: an average would bury the centre, where a film keeps its speech. Four channels may have no centre. */
  private fun weights(channels: Int) = FloatArray(channels) { c ->
    when {
      channels == 1 -> 1f
      c < 2 || channels == 4 -> 0.707f
      c == 2 -> 1f
      c == 3 && channels >= 6 -> 0f
      else -> 0.5f
    }
  }
}
