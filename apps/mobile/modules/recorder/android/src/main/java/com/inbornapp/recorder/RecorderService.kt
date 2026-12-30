package com.inbornapp.recorder

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.io.File

/**
 * Holds the process while the phone is locked, for two jobs: the microphone during a recording, and the writing-out
 * that follows it. The notification always says which of the two is happening and can end either.
 */
class RecorderService : Service() {
  /** The words are the app's: this module has no language of its own. */
  class Texts(val channel: String, val recording: String, val silenced: String, val paused: String, val working: String, val pause: String, val resume: String, val stop: String)

  companion object {
    private const val CHANNEL = "inborn.recording"
    private const val ID = 4101
    private const val START = "start"
    private const val PAUSE = "pause"
    private const val RESUME = "resume"
    private const val STOP = "stop"
    private const val WORK = "work"
    private const val STOP_WORK = "stop-work"
    /** One transcription step never takes this long; the lock is taken again at each one. */
    private const val LOCK_MS = 10 * 60_000L
    /** How long the app has, after a recording ends, to say whether it goes on to write it out. */
    private const val HANDOVER_MS = 20_000L

    @Volatile private var texts: Texts? = null
    @Volatile private var target: File? = null
    @Volatile private var settle: ((Throwable?) -> Unit)? = null
    @Volatile var working = false
      private set
    /** The recording ended and the app has not answered yet; leaving the foreground now could not be undone from the background. */
    @Volatile private var handover = false
    @Volatile private var live: RecorderService? = null

    fun record(context: Context, file: File, words: Texts, done: (Throwable?) -> Unit) {
      texts = words
      target = file
      settle = done
      ContextCompat.startForegroundService(context, intent(context, START))
    }

    /** Called with the app on screen, or while the service still runs after a recording: Android refuses it otherwise. */
    fun setWorking(context: Context, on: Boolean, words: Texts?) {
      if (words != null) texts = words
      working = on
      handover = false
      val service = live
      if (service != null) return service.refresh()
      if (on) ContextCompat.startForegroundService(context, intent(context, WORK))
    }

    private fun intent(context: Context, action: String) = Intent(context, RecorderService::class.java).setAction(action)
  }

  private var lock: PowerManager.WakeLock? = null
  private var wasRecording = false
  private val main = Handler(Looper.getMainLooper())

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    live = this
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      START -> begin()
      PAUSE -> Recorder.pause()
      RESUME -> Recorder.resume()
      STOP -> Recorder.stop()
      WORK -> refresh()
      STOP_WORK -> stopWork()
      else -> stopSelf()
    }
    return START_NOT_STICKY
  }

  private fun begin() {
    val done = settle
    settle = null
    try {
      show(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
      Recorder.start(this, target!!) { ContextCompat.getMainExecutor(this).execute { refresh() } }
      done?.invoke(null)
      refresh()
    } catch (e: Exception) {
      done?.invoke(e)
      refresh()
    }
  }

  private fun stopWork() {
    working = false
    handover = false
    Recorder.listener?.onStopWork()
    refresh()
  }

  private fun refresh() {
    val recording = Recorder.state != Recorder.IDLE
    if (wasRecording && !recording) {
      handover = true
      main.postDelayed({
        if (handover) {
          handover = false
          refresh()
        }
      }, HANDOVER_MS)
    }
    wasRecording = recording
    when {
      recording -> {
        hold(false)
        show(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
      }
      working || handover -> {
        hold(true)
        show(ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
      }
      else -> {
        hold(false)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
      }
    }
  }

  private fun show(type: Int) {
    try {
      ServiceCompat.startForeground(this, ID, notification(), if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) type else 0)
    } catch (e: Exception) {
      /* Android 12+ may refuse the change of job from the background: the work then goes on for as long as the process is kept. */
      if (type == ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE) throw e
    }
  }

  private fun notification(): Notification {
    val words = texts!!
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, words.channel, NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
    }
    val open = PendingIntent.getActivity(this, 0, packageManager.getLaunchIntentForPackage(packageName), PendingIntent.FLAG_IMMUTABLE)
    val b = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.recorder_mark)
      .setContentIntent(open)
      .setOngoing(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
    when (Recorder.state) {
      Recorder.IDLE -> b.setSmallIcon(R.drawable.writing_mark).setContentTitle(words.working).setProgress(0, 0, true).addAction(0, words.stop, action(STOP_WORK))
      Recorder.PAUSED -> b.setContentTitle(words.paused).addAction(0, words.resume, action(RESUME)).addAction(0, words.stop, action(STOP))
      else -> b.setContentTitle(if (Recorder.silenced) words.silenced else words.recording)
        .setUsesChronometer(true).setWhen(System.currentTimeMillis() - Recorder.durationMs).setShowWhen(true)
        .addAction(0, words.pause, action(PAUSE)).addAction(0, words.stop, action(STOP))
    }
    return b.build()
  }

  private fun action(name: String): PendingIntent =
    PendingIntent.getService(this, name.hashCode(), Intent(this, RecorderService::class.java).setAction(name), PendingIntent.FLAG_IMMUTABLE)

  private fun hold(on: Boolean) {
    if (!on) {
      lock?.let { if (it.isHeld) it.release() }
      lock = null
      return
    }
    val l = lock ?: (getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "inborn:writing").apply { setReferenceCounted(false) }.also { lock = it }
    l.acquire(LOCK_MS)
  }

  /** Android 15 ends a data-sync service after six hours a day; the work resumes the next time the app is opened. */
  override fun onTimeout(startId: Int, fgsType: Int) = stopWork()

  override fun onDestroy() {
    hold(false)
    live = null
    super.onDestroy()
  }
}
