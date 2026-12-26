package com.inbornapp.recorder

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioRecordingConfiguration
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.concurrent.thread
import kotlin.math.log10
import kotlin.math.sqrt

/**
 * The one recording of the process. It belongs to the service, not to the JavaScript side: the activity and its
 * runtime can die while the phone is locked, and the audio keeps reaching the disk.
 */
internal object Recorder {
  interface Listener {
    fun onLevel(db: Double, durationMs: Long)
    fun onState()
    /** Stop was pressed while a recording was being written out. */
    fun onStopWork()
  }

  const val IDLE = "idle"
  const val RECORDING = "recording"
  const val PAUSED = "paused"

  /** Below this the phone itself starts to fail, so the recording ends while it can still be saved (also in index.ts). */
  const val MIN_FREE_BYTES = 40L * 1024 * 1024
  const val START_FREE_BYTES = 2 * MIN_FREE_BYTES

  @Volatile var state = IDLE
    private set
  @Volatile var file: File? = null
    private set
  @Volatile var durationMs = 0L
    private set
  /** Another app (a call) holds the microphone: Android hands us zeros and never an error. */
  @Volatile var silenced = false
    private set
  /** How much of this recording is silence for that reason. */
  @Volatile var silencedMs = 0L
    private set
  /** Why the last recording ended when it was not the user: "space" or "microphone". */
  @Volatile var endedBy: String? = null
    private set
  @Volatile var listener: Listener? = null

  private var worker: Thread? = null
  private var onChange: (() -> Unit)? = null

  @SuppressLint("MissingPermission")
  @Synchronized
  fun start(context: Context, target: File, changed: () -> Unit) {
    check(state == IDLE) { "already recording" }
    if (target.parentFile!!.usableSpace < START_FREE_BYTES) throw IllegalStateException("space")
    val min = AudioRecord.getMinBufferSize(Wav.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val mic = AudioRecord(MediaRecorder.AudioSource.MIC, Wav.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, Wav.RATE * 4))
    if (mic.state != AudioRecord.STATE_INITIALIZED) {
      mic.release()
      throw IllegalStateException("microphone")
    }
    val out = try {
      FileOutputStream(target)
    } catch (e: Exception) {
      mic.release()
      throw e
    }
    try {
      out.write(Wav.header(0))
      mic.startRecording()
      check(mic.recordingState == AudioRecord.RECORDSTATE_RECORDING)
    } catch (e: Exception) {
      mic.release()
      out.close()
      target.delete()
      throw IllegalStateException("microphone", e)
    }
    file = target
    durationMs = 0
    silenced = false
    silencedMs = 0
    endedBy = null
    state = RECORDING
    onChange = changed
    val watch = watchSilencing(context, mic)
    worker = thread(name = "inborn-recorder", priority = Thread.MAX_PRIORITY) {
      try {
        pump(mic, out, target)
      } catch (_: Exception) {
        endedBy = "microphone"
      } finally {
        watch()
        try { mic.stop() } catch (_: Exception) {}
        mic.release()
        try { out.fd.sync() } catch (_: Exception) {}
        try { out.close() } catch (_: Exception) {}
        try { Wav.seal(target) } catch (_: Exception) {}
        try { durationMs = Wav.durationMs(target) } catch (_: Exception) {}
        /* Together, so that a Stop pressed at this moment finds either a recording to end or none at all. */
        synchronized(Recorder) {
          worker = null
          silenced = false
          state = IDLE
        }
        notifyChange()
      }
    }
    notifyChange()
  }

  fun pause() = move(RECORDING, PAUSED)
  fun resume() = move(PAUSED, RECORDING)

  /** Blocks until the last buffer is on disk; the file is whole when this returns. */
  fun stop(): File? {
    val t = synchronized(this) { worker?.also { state = STOPPING } } ?: return file
    if (Thread.currentThread() !== t) t.join(4_000)
    return file
  }

  private const val STOPPING = "stopping"

  @Synchronized
  private fun move(from: String, to: String) {
    if (state != from) return
    state = to
    notifyChange()
  }

  private fun notifyChange() {
    onChange?.invoke()
    listener?.onState()
  }

  private fun pump(mic: AudioRecord, out: FileOutputStream, target: File) {
    val frame = ShortArray(Wav.RATE / 10)
    val bytes = ByteBuffer.allocate(frame.size * 2).order(ByteOrder.LITTLE_ENDIAN)
    var written = 0L
    var lost = 0L
    var ticks = 0
    var dead = 0
    while (state == RECORDING || state == PAUSED) {
      if (state == PAUSED) {
        /* The microphone is given back, so the system's recording mark goes out while nothing is being kept. */
        mic.stop()
        while (state == PAUSED) Thread.sleep(50)
        if (state != RECORDING) return
        mic.startRecording()
      }
      val n = mic.read(frame, 0, frame.size)
      if (n <= 0) {
        if (++dead > 20) {
          endedBy = "microphone"
          return
        }
        Thread.sleep(50)
        continue
      }
      dead = 0
      /* Pause was pressed while this one was being heard. */
      if (state == PAUSED) continue
      bytes.clear()
      bytes.asShortBuffer().put(frame, 0, n)
      try {
        out.write(bytes.array(), 0, n * 2)
      } catch (_: java.io.IOException) {
        endedBy = "space"
        return
      }
      written += n * 2
      durationMs = written / Wav.BYTES_PER_MS
      if (silenced) {
        lost += n * 2
        silencedMs = lost / Wav.BYTES_PER_MS
      }
      listener?.onLevel(db(frame, n), durationMs)
      if (++ticks % 20 == 0) try { out.fd.sync() } catch (_: Exception) {}
      if (ticks % 100 == 0 && target.parentFile!!.usableSpace < MIN_FREE_BYTES) {
        endedBy = "space"
        return
      }
    }
  }

  private fun db(frame: ShortArray, n: Int): Double {
    var sum = 0.0
    for (i in 0 until n) sum += frame[i].toDouble() * frame[i]
    return 20 * log10(sqrt(sum / n) / 32768 + 1e-6)
  }

  private fun watchSilencing(context: Context, mic: AudioRecord): () -> Unit {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return {}
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val session = mic.audioSessionId
    val callback = object : AudioManager.AudioRecordingCallback() {
      override fun onRecordingConfigChanged(configs: MutableList<AudioRecordingConfiguration>) {
        val now = configs.any { it.clientAudioSessionId == session && it.isClientSilenced }
        if (now == silenced) return
        silenced = now
        notifyChange()
      }
    }
    audio.registerAudioRecordingCallback(callback, Handler(Looper.getMainLooper()))
    /* The callback tells only of changes, and the call may have been there first. */
    callback.onRecordingConfigChanged(audio.activeRecordingConfigurations)
    return { audio.unregisterAudioRecordingCallback(callback) }
  }
}
