package com.inbornapp.recorder

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper

/** Plays one recording at a time; everything here runs on the main thread. */
internal class Player(private val context: Context, private val report: (positionMs: Int, durationMs: Int, playing: Boolean) -> Unit) {
  private val main = Handler(Looper.getMainLooper())
  private val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private var player: MediaPlayer? = null
  private var focus: AudioFocusRequest? = null
  private var path: String? = null
  private var rate = 1f
  private val tick = object : Runnable {
    override fun run() {
      val p = player ?: return
      report(p.currentPosition, p.duration, p.isPlaying)
      if (p.isPlaying) main.postDelayed(this, 200)
    }
  }

  fun play(file: String, fromMs: Int?) {
    val p = open(file)
    if (fromMs != null) p.seekTo(fromMs.toLong(), MediaPlayer.SEEK_CLOSEST)
    takeFocus()
    p.start()
    if (rate != 1f) p.playbackParams = p.playbackParams.setSpeed(rate)
    kick()
  }

  fun pause() {
    player?.let { if (it.isPlaying) it.pause() }
    dropFocus()
    kick()
  }

  fun seek(ms: Int) {
    player?.seekTo(ms.toLong(), MediaPlayer.SEEK_CLOSEST)
    kick()
  }

  /** `playbackParams` starts a paused player, so the speed waits for the next play. */
  fun speed(value: Float) {
    rate = value
    player?.let { if (it.isPlaying) it.playbackParams = it.playbackParams.setSpeed(value) }
  }

  fun close() {
    main.removeCallbacks(tick)
    player?.release()
    player = null
    path = null
    dropFocus()
  }

  private fun open(file: String): MediaPlayer {
    player?.let { if (path == file) return it }
    close()
    val p = MediaPlayer()
    p.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
    p.setDataSource(file)
    p.prepare()
    p.setOnCompletionListener {
      dropFocus()
      report(it.duration, it.duration, false)
    }
    player = p
    path = file
    return p
  }

  private fun kick() {
    main.removeCallbacks(tick)
    main.post(tick)
  }

  private fun takeFocus() {
    val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
      .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build())
      .setOnAudioFocusChangeListener({ if (it < 0) pause() }, main)
      .build()
    if (audio.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) focus = request
  }

  private fun dropFocus() {
    focus?.let(audio::abandonAudioFocusRequest)
    focus = null
  }
}
