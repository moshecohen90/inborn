package com.inbornapp.recorder

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class Words : Record {
  @Field val channel = ""
  @Field val recording = ""
  @Field val silenced = ""
  @Field val paused = ""
  @Field val working = ""
  @Field val pause = ""
  @Field val resume = ""
  @Field val stop = ""
}

/** Recording that outlives the screen, the files it makes, and their playback (docs in index.ts). */
class RecorderModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var player: Player? = null
  private val imports = AtomicInteger()
  private val decodes = AtomicInteger()

  override fun definition() = ModuleDefinition {
    Name("Recorder")

    Events("onLevel", "onState", "onPlayer", "onImport", "onStopWork")

    OnCreate {
      Recorder.listener = object : Recorder.Listener {
        override fun onLevel(db: Double, durationMs: Long) = sendEvent("onLevel", mapOf("db" to db, "durationMs" to durationMs))
        override fun onState() = sendEvent("onState", snapshot())
        override fun onStopWork() = sendEvent("onStopWork")
      }
    }

    OnDestroy {
      Recorder.listener = null
      main.post { player?.close() }
    }

    Function("state") { snapshot() }

    AsyncFunction("start") { path: String, words: Words, promise: Promise ->
      if (Recorder.state != Recorder.IDLE) return@AsyncFunction promise.reject(CodedException("ERR_BUSY", "already recording", null))
      val file = fileOf(path)
      file.parentFile?.mkdirs()
      RecorderService.record(context(), file, texts(words)) { e ->
        if (e == null) promise.resolve(null)
        else promise.reject(CodedException(if (e.message == "space") "ERR_SPACE" else "ERR_MICROPHONE", e.message ?: "could not start", e))
      }
    }

    Function("pause") { Recorder.pause() }
    Function("resume") { Recorder.resume() }

    AsyncFunction("stop") {
      Recorder.stop()
      snapshot()
    }

    /** Keeps the process and the processor awake while a recording is written out. */
    AsyncFunction("setWorking") { on: Boolean, words: Words? ->
      try {
        RecorderService.setWorking(context(), on, words?.let(::texts))
        true
      } catch (_: Exception) {
        false
      }
    }

    /** After a crash: the header says how long the file was meant to be, the disk says how long it is. */
    AsyncFunction("repair") Coroutine { path: String ->
      aside {
        val file = fileOf(path)
        if (Wav.dataBytes(file) > 0) Wav.seal(file)
        Wav.durationMs(file).toDouble()
      }
    }

    AsyncFunction("slice") Coroutine { path: String, fromMs: Double, minMs: Double, maxMs: Double, last: Boolean, out: String ->
      aside {
        Slicer.cut(fileOf(path), fromMs.toLong(), minMs.toLong(), maxMs.toLong(), last, fileOf(out))
          ?.let { mapOf("endMs" to it.endMs.toDouble(), "peakDb" to it.peakDb) }
      }
    }

    AsyncFunction("peaks") Coroutine { path: String, count: Int -> aside { Slicer.peaks(fileOf(path), count) } }

    AsyncFunction("compress") Coroutine { wav: String, m4a: String -> aside { Codec.toM4a(fileOf(wav), fileOf(m4a)) } }

    AsyncFunction("importMedia") Coroutine { uri: String, wav: String ->
      toWav(imports, uri, wav) { sendEvent("onImport", mapOf("share" to it)) }
    }

    Function("cancelImport") { imports.incrementAndGet(); Unit }

    AsyncFunction("decode") Coroutine { path: String, wav: String -> toWav(decodes, path, wav) {} }

    Function("cancelDecode") { decodes.incrementAndGet(); Unit }

    Function("play") { path: String, fromMs: Double? -> onMain { it.play(fileOf(path).path, fromMs?.toInt()) } }
    Function("pausePlayer") { onMain { it.pause() } }
    Function("seek") { ms: Double -> onMain { it.seek(ms.toInt()) } }
    Function("setSpeed") { rate: Double -> onMain { it.speed(rate.toFloat()) } }
    Function("closePlayer") { onMain { it.close() } }
  }

  /** Off the one queue that the native modules share: that is where a Stop waits for its turn. */
  private suspend fun <T> aside(run: () -> T): T = withContext(Dispatchers.IO) { run() }

  private suspend fun toWav(runs: AtomicInteger, source: String, wav: String, progress: (Double) -> Unit): Double {
    val run = runs.incrementAndGet()
    return aside {
      val target = fileOf(wav)
      target.parentFile?.mkdirs()
      try {
        Codec.toWav(context(), Uri.parse(source), target, { runs.get() != run }, progress)
      } catch (e: Exception) {
        throw CodedException(
          when (e.message) { "no-audio" -> "ERR_NO_AUDIO"; "cancelled" -> "ERR_CANCELLED"; "space" -> "ERR_SPACE"; else -> "ERR_IMPORT" },
          e.message ?: "could not read the file", e,
        )
      }
      Wav.durationMs(target).toDouble()
    }
  }

  private fun onMain(run: (Player) -> Unit) {
    main.post {
      val p = player ?: Player(context()) { at, of, playing -> sendEvent("onPlayer", mapOf("positionMs" to at, "durationMs" to of, "playing" to playing)) }.also { player = it }
      try {
        run(p)
      } catch (e: Exception) {
        p.close()
        sendEvent("onPlayer", mapOf("positionMs" to 0, "durationMs" to 0, "playing" to false, "error" to (e.message ?: "player")))
      }
    }
  }

  private fun snapshot() = mapOf(
    "state" to if (Recorder.state == Recorder.RECORDING || Recorder.state == Recorder.PAUSED) Recorder.state else Recorder.IDLE,
    "path" to Recorder.file?.path,
    "durationMs" to Recorder.durationMs.toDouble(),
    "silenced" to Recorder.silenced,
    "silencedMs" to Recorder.silencedMs.toDouble(),
    "endedBy" to Recorder.endedBy,
  )

  private fun texts(w: Words) = RecorderService.Texts(w.channel, w.recording, w.silenced.ifEmpty { w.recording }, w.paused, w.working, w.pause, w.resume, w.stop)

  private fun context(): Context = appContext.reactContext?.applicationContext ?: throw CodedException("ERR_NO_CONTEXT", "no context", null)

  private fun fileOf(path: String): File = File(if (path.startsWith("file:")) Uri.parse(path).path!! else path)
}
