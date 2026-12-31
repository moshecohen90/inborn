package com.inbornapp.litertlm

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.Debug
import android.os.Process
import android.os.SystemClock
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.ExperimentalApi
import com.google.ai.edge.litertlm.ExperimentalFlags
import com.google.ai.edge.litertlm.InputData
import com.google.ai.edge.litertlm.LogSeverity
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import com.google.ai.edge.litertlm.RepetitionPenaltyConfig
import com.google.ai.edge.litertlm.ResponseCallback
import com.google.ai.edge.litertlm.ResponseFormat
import com.google.ai.edge.litertlm.SamplerConfig
import com.google.ai.edge.litertlm.Session
import com.google.ai.edge.litertlm.SessionConfig
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.util.concurrent.CancellationException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

private const val ENGINE_VERSION = "0.21.0"
private const val PREFS = "litert-lm"
private const val CACHE = "litert-lm"

/** Prints what it is given and nothing else: the app writes the turns of the prompt itself. */
private const val AS_WRITTEN = "{% for m in messages %}{% if m['content'] is string %}{{ m['content'] }}{% else %}{% for c in m['content'] %}{{ c['text'] }}{% endfor %}{% endif %}{% endfor %}"

class LoadOptions : Record {
  @Field val gpu: Boolean = false
  @Field val nCtx: Int = 4096
  @Field val threads: Int? = null
  /** Folder of the engine's own files for this model and this processor, under the app's cache. */
  @Field val cache: String = "default"
}

class OpenOptions : Record {
  /** `true` for a reply that needs penalties or a form: it cannot be read ahead in pieces. */
  @Field val talk: Boolean = false
  @Field val json: Boolean = false
  @Field val temperature: Double = 0.7
  @Field val topP: Double = 0.95
  @Field val topK: Int = 64
  @Field val seed: Int = 0
}

class WriteOptions : Record {
  @Field val maxTokens: Int = 512
  @Field val repeatPenalty: Float? = null
  @Field val repeatLastN: Int? = null
  @Field val presencePenalty: Float? = null
  @Field val frequencyPenalty: Float? = null
  @Field val schema: String? = null
}

/** A text the model has read, ready to be read further, copied or answered. */
private sealed class Read {
  abstract fun cancel()
  abstract fun copy(): Read
  abstract fun close()

  class Pages(val session: Session) : Read() {
    override fun cancel() = session.cancelProcess()
    override fun copy() = Pages(session.clone())
    override fun close() = session.close()

    /** The engine reports a stop here like any other failure; only the state of the session tells them apart. */
    fun take(text: String) {
      try {
        session.runPrefill(listOf(InputData.Text(text)))
      } catch (e: Exception) {
        throw if (session.isAlive) e else CancellationException("stopped")
      }
      if (!session.isAlive) throw CancellationException("stopped")
    }
  }

  class Talk(val conversation: Conversation) : Read() {
    override fun cancel() = conversation.cancelProcess()
    override fun copy() = Talk(conversation.clone())
    override fun close() {
      if (conversation.isAlive) conversation.close()
    }
  }
}

/** What came back from one reply; the text itself went out as events. */
private class Reply(private val started: Long) {
  val done = CountDownLatch(1)
  @Volatile var error: Throwable? = null
  @Volatile var tokens = 0
  @Volatile var enough = false
  private var first = 0L
  private var last = 0L

  fun word() {
    last = SystemClock.elapsedRealtime()
    if (tokens++ == 0) first = last
  }

  fun figures(reason: String, promptTokens: Int, written: Int): Map<String, Any> = mapOf(
    "reason" to reason,
    "promptTokens" to promptTokens,
    "tokens" to written,
    "ttftMs" to (if (first == 0L) 0 else first - started).toDouble(),
    "tokPerSec" to (if (tokens > 1 && last > first) (tokens - 1) * 1000.0 / (last - first) else 0.0),
  )
}

/**
 * Google's LiteRT-LM on Android. Every native call runs on one thread, in order; only a stop comes from outside it.
 * What to read, what to keep and which processor to use is decided in src/adapters/liteRtLm.ts.
 */
@OptIn(ExperimentalApi::class)
class LiteRtLmModule : Module() {
  private val worker = Executors.newSingleThreadExecutor { Thread(it, "litert-lm") }
  private var engine: Engine? = null
  private val reads = HashMap<String, Read>()
  private val running = AtomicReference<Read?>()

  override fun definition() = ModuleDefinition {
    Name("LiteRtLm")

    Events("onText")

    Constants("version" to ENGINE_VERSION, "phone" to Build.FINGERPRINT, "pid" to Process.myPid())

    AsyncFunction("load") { path: String, opts: LoadOptions, promise: Promise ->
      work(promise, "ERR_LITERT_LOAD") {
        shut()
        /* The engine would print what it reads into the system log. */
        Engine.setNativeMinLogSeverity(LogSeverity.INFINITY)
        ExperimentalFlags.enableBenchmark = true
        val cache = File(File(context().cacheDir, CACHE), opts.cache).apply { mkdirs() }
        val threads = opts.threads
        val backend = if (opts.gpu) Backend.GPU() else if (threads != null) Backend.CPU(threads) else Backend.CPU()
        val next = Engine(EngineConfig(modelPath = path, backend = backend, maxNumTokens = opts.nCtx, cacheDir = cache.path))
        val started = SystemClock.elapsedRealtime()
        next.initialize()
        engine = next
        val took = SystemClock.elapsedRealtime() - started
        took.toDouble()
      }
    }

    AsyncFunction("unload") { promise: Promise ->
      stop()
      work(promise, "ERR_LITERT_UNLOAD") { shut() }
    }

    AsyncFunction("open") { id: String, opts: OpenOptions, promise: Promise ->
      work(promise, "ERR_LITERT_OPEN") {
        drop(id)
        val sampler = SamplerConfig(topK = opts.topK, topP = opts.topP, temperature = opts.temperature, seed = opts.seed)
        val read = if (opts.talk) {
          Read.Talk(loaded().createConversation(ConversationConfig(samplerConfig = sampler, automaticToolCalling = false, enableResponseFormat = opts.json, chatTemplate = AS_WRITTEN)))
        } else {
          Read.Pages(loaded().createSession(SessionConfig(samplerConfig = sampler, applyPromptTemplate = false)))
        }
        reads[id] = read
        null
      }
    }

    AsyncFunction("copy") { from: String, to: String, promise: Promise ->
      work(promise, "ERR_LITERT_COPY") {
        drop(to)
        reads[to] = held(from).copy()
        null
      }
    }

    AsyncFunction("close") { id: String, promise: Promise ->
      work(promise, "ERR_LITERT_CLOSE") { drop(id) }
    }

    /** Resolves with the tokens read. A read that is stopped or fails takes `id` with it. */
    AsyncFunction("read") { id: String, text: String, promise: Promise ->
      work(promise, "ERR_LITERT_READ") {
        val pages = held(id) as Read.Pages
        during(id, pages) { pages.take(text) }
        pages.session.getBenchmarkInfo().lastPrefillTokenCount
      }
    }

    /** Reads `text`, writes the reply as `onText` events and resolves with how it ended: `stop`, `length` or `cancelled`. Only a reply that ends with `stop` leaves `id` open. */
    AsyncFunction("write") { id: String, text: String, opts: WriteOptions, promise: Promise ->
      work(promise, "ERR_LITERT_WRITE") {
        when (val read = held(id)) {
          is Read.Pages -> writePages(id, read, text, opts)
          is Read.Talk -> writeTalk(id, read, text, opts)
        }
      }
    }

    /** Ends what is being read or written; a no-op when nothing is. */
    Function("stop") { stop() }

    AsyncFunction("memory") {
      val info = ActivityManager.MemoryInfo().also { activityManager().getMemoryInfo(it) }
      mapOf("freeMB" to info.availMem / 1048576.0, "appMB" to Debug.getPss() / 1024.0, "low" to info.lowMemory)
    }

    Function("recall") { key: String -> prefs().getString(key, null) }

    /** On the disk when it returns: what it says must outlive a crash in the very next call. */
    Function("remember") { key: String, value: String? ->
      val edit = if (value == null) prefs().edit().remove(key) else prefs().edit().putString(key, value)
      edit.commit()
    }

    /** Why an earlier run of the app ended (ApplicationExitInfo.REASON_*); null where the phone does not say. */
    Function("exitReason") { pid: Int ->
      if (Build.VERSION.SDK_INT < 30) null
      else try {
        activityManager().getHistoricalProcessExitReasons(context().packageName, pid, 1).firstOrNull()?.reason
      } catch (_: Exception) {
        null
      }
    }

    /** Deletes the engine's own files of every model but `keep`; resolves with the bytes given back. */
    AsyncFunction("clearCache") { keep: String? ->
      val root = File(context().cacheDir, CACHE)
      var freed = 0L
      for (folder in root.listFiles() ?: emptyArray()) {
        if (folder.name == keep) continue
        freed += folder.walkBottomUp().filter { it.isFile }.sumOf { it.length() }
        folder.deleteRecursively()
      }
      freed.toDouble()
    }

    /** The licence and third-party notices of one engine package (build.gradle stages them). */
    AsyncFunction("notice") { name: String ->
      context().assets.open("litert-lm/$name.txt").bufferedReader().use { it.readText() }
    }

    OnDestroy {
      stop()
      worker.execute { shut() }
      worker.shutdown()
    }
  }

  private fun writePages(id: String, pages: Read.Pages, text: String, opts: WriteOptions): Map<String, Any> {
    val reply = Reply(SystemClock.elapsedRealtime())
    var promptTokens = 0
    var stopped = false
    during(id, pages) {
      try {
        if (text.isNotEmpty()) {
          pages.take(text)
          promptTokens = pages.session.getBenchmarkInfo().lastPrefillTokenCount
        }
        pages.session.runDecodeStream(object : ResponseCallback {
          override fun onNext(response: String) {
            if (reply.enough) return
            reply.word()
            say(id, response)
            if (reply.tokens >= opts.maxTokens) {
              reply.enough = true
              pages.cancel()
            }
          }

          override fun onDone() = reply.done.countDown()

          override fun onError(throwable: Throwable) {
            reply.error = throwable
            reply.done.countDown()
          }
        })
        reply.done.await()
      } catch (e: CancellationException) {
        reply.error = e
      }
      stopped = settle(reply)
    }
    /* A stop that came as the last word did ends the session as well. */
    val alive = !stopped && pages.session.isAlive
    return ended(id, reply, if (reply.enough) "length" else if (alive) "stop" else "cancelled", promptTokens, reply.tokens)
  }

  private fun writeTalk(id: String, talk: Read.Talk, text: String, opts: WriteOptions): Map<String, Any> {
    val reply = Reply(SystemClock.elapsedRealtime())
    var stopped = false
    during(id, talk) {
      talk.conversation.sendMessageStream(
        Message.user(text),
        object : MessageCallback {
          override fun onMessage(message: Message) {
            val said = message.toString()
            if (said.isEmpty()) return
            reply.word()
            say(id, said)
          }

          override fun onDone() = reply.done.countDown()

          override fun onError(throwable: Throwable) {
            reply.error = throwable
            reply.done.countDown()
          }
        },
        repetitionPenaltyConfig = penalties(opts),
        maxOutputToken = opts.maxTokens,
        responseFormat = opts.schema?.let { ResponseFormat.json(it) },
      )
      reply.done.await()
      stopped = settle(reply)
    }
    if (stopped) return ended(id, reply, "cancelled", 0, reply.tokens)
    val info = talk.conversation.getBenchmarkInfo()
    return ended(id, reply, if (info.lastDecodeTokenCount >= opts.maxTokens) "length" else "stop", info.lastPrefillTokenCount, info.lastDecodeTokenCount)
  }

  /** True when the reply was stopped; a reply that broke throws. */
  private fun settle(reply: Reply): Boolean {
    val error = reply.error ?: return false
    if (error is CancellationException) return true
    throw error
  }

  private fun ended(id: String, reply: Reply, reason: String, promptTokens: Int, written: Int): Map<String, Any> {
    if (reason != "stop") drop(id)
    return reply.figures(reason, promptTokens, written)
  }

  private fun penalties(opts: WriteOptions): RepetitionPenaltyConfig? {
    val repeat = opts.repeatPenalty?.takeIf { it > 1f }
    val presence = opts.presencePenalty?.takeIf { it != 0f }
    val frequency = opts.frequencyPenalty?.takeIf { it != 0f }
    if (repeat == null && presence == null && frequency == null) return null
    return RepetitionPenaltyConfig(repeat, presence, frequency, opts.repeatLastN)
  }

  private fun say(id: String, text: String) = sendEvent("onText", mapOf("id" to id, "text" to text))

  /** Runs a native call a stop can reach; whatever breaks inside it leaves nothing of `id` to go on with. */
  private inline fun during(id: String, read: Read, call: () -> Unit) {
    running.set(read)
    try {
      call()
    } catch (e: Throwable) {
      running.set(null)
      drop(id)
      throw e
    } finally {
      running.set(null)
    }
  }

  private fun stop() {
    try {
      running.get()?.cancel()
    } catch (_: IllegalStateException) {
      /* It ended by itself just now. */
    }
  }

  private fun work(promise: Promise, code: String, call: () -> Any?) {
    worker.execute {
      try {
        val result = call()
        promise.resolve(if (result == Unit) null else result)
      } catch (e: CancellationException) {
        promise.reject(CodedException("ERR_LITERT_STOPPED", "stopped", e))
      } catch (e: Throwable) {
        promise.reject(CodedException(code, e.message ?: e.javaClass.simpleName, e))
      }
    }
  }

  private fun loaded(): Engine = engine ?: throw IllegalStateException("model not loaded")

  private fun held(id: String): Read = reads[id] ?: throw IllegalStateException("nothing read under this name")

  private fun drop(id: String) {
    reads.remove(id)?.close()
  }

  /** The engine refuses to close while something it read is still open. */
  private fun shut() {
    for (read in reads.values) read.close()
    reads.clear()
    engine?.close()
    engine = null
  }

  private fun context(): Context = appContext.reactContext ?: throw IllegalStateException("no context")

  private fun activityManager() = context().getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager

  private fun prefs() = context().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
