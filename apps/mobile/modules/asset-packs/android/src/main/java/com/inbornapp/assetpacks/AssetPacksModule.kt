package com.inbornapp.assetpacks

import com.google.android.play.core.assetpacks.AssetPackManager
import com.google.android.play.core.assetpacks.AssetPackManagerFactory
import com.google.android.play.core.assetpacks.AssetPackState
import com.google.android.play.core.assetpacks.AssetPackStateUpdateListener
import com.google.android.play.core.assetpacks.AssetPackStates
import com.google.android.play.core.assetpacks.model.AssetPackStorageMethod
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.RandomAccessFile
import kotlin.concurrent.thread

import android.system.ErrnoException
import android.system.Os

/** Play Asset Delivery bridge: packs arrive through Play, never through a socket the app opens (spec §5.1). */
class AssetPacksModule : Module() {
  private val manager: AssetPackManager by lazy {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    AssetPackManagerFactory.getInstance(context.applicationContext)
  }

  /* Play pushes progress here; polling would miss WAITING_FOR_WIFI / REQUIRES_USER_CONFIRMATION between ticks. */
  private val listener = AssetPackStateUpdateListener { state -> sendEvent(PACK_STATE, stateOf(state)) }
  private var listening = false

  override fun definition() = ModuleDefinition {
    Name("AssetPacks")
    Events(PACK_STATE)

    OnStartObserving {
      if (!listening) {
        manager.registerListener(listener)
        listening = true
      }
    }
    OnStopObserving {
      if (listening) {
        manager.unregisterListener(listener)
        listening = false
      }
    }
    OnDestroy {
      if (listening) manager.unregisterListener(listener)
    }

    Function("getPackPath") { packName: String ->
      manager.getPackLocation(packName)?.assetsPath()
    }

    /* An install-time pack ships inside the app's split APKs: Play reports it with no path, and its assets are read through the AssetManager. */
    Function("isApkPack") { packName: String ->
      manager.getPackLocation(packName)?.packStorageMethod() == AssetPackStorageMethod.APK_ASSETS
    }

    /* Streams an APK asset into `destPath` through a .part (a model file is whole or absent); resolves with the bytes written. */
    AsyncFunction("copyApkAsset") { assetName: String, destPath: String, promise: Promise ->
      thread(name = "asset-unpack") {
        val dest = File(destPath.removePrefix("file://"))
        val part = File(dest.path + ".part")
        try {
          val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
          dest.parentFile?.mkdirs()
          var total = 0L
          context.assets.open(assetName).use { input ->
            FileOutputStream(part).use { out ->
              val buffer = ByteArray(4 * 1024 * 1024)
              while (true) {
                val n = input.read(buffer)
                if (n <= 0) break
                out.write(buffer, 0, n)
                total += n
              }
              out.fd.sync()
            }
          }
          if (dest.exists() && !dest.delete()) throw IllegalStateException("cannot replace ${dest.name}")
          if (!part.renameTo(dest)) throw IllegalStateException("rename failed for ${dest.name}")
          promise.resolve(total.toDouble())
        } catch (e: Exception) {
          part.delete()
          promise.reject("ERR_UNPACK", e.message, e)
        }
      }
    }

    /* Shards delivered as separate packs are joined by symlinks in app storage so llama.cpp finds them beside each other. */
    Function("linkInto") { dir: String, links: Map<String, String> ->
      val target = File(dir)
      if (!target.isDirectory && !target.mkdirs()) return@Function null
      for ((name, source) in links) {
        if (!File(source).exists()) return@Function null
        val link = File(target, name)
        if (link.exists() || isBrokenLink(link)) link.delete()
        try {
          Os.symlink(source, link.path)
        } catch (e: ErrnoException) {
          return@Function null
        }
      }
      target.path
    }

    /* A hard link survives Play's removePack without a second copy on disk; a byte copy only if the link is refused. */
    AsyncFunction("adoptInto") { dir: String, files: Map<String, String>, promise: Promise ->
      thread(name = "asset-adopt") {
        try {
          promise.resolve(adopt(File(dir), files))
        } catch (e: Exception) {
          promise.reject("ERR_ADOPT", e.message, e)
        }
      }
    }

    /* A model too big for one pack comes in pieces of one file; resolves with that file's size once the piece is on the disk. */
    AsyncFunction("appendPiece") { source: String, dest: String, at: Double, promise: Promise ->
      thread(name = "asset-join") {
        try {
          promise.resolve(append(File(source), File(dest), at.toLong()).toDouble())
        } catch (e: Exception) {
          promise.reject("ERR_JOIN", e.message, e)
        }
      }
    }

    AsyncFunction("fetch") { packName: String, promise: Promise ->
      manager.fetch(listOf(packName))
        .addOnSuccessListener { promise.resolve(stateOf(packName, it)) }
        .addOnFailureListener { promise.reject("ERR_ASSET_PACK_FETCH", it.message, it) }
    }

    AsyncFunction("getPackState") { packName: String, promise: Promise ->
      manager.getPackStates(listOf(packName))
        .addOnSuccessListener { promise.resolve(stateOf(packName, it)) }
        .addOnFailureListener { promise.reject("ERR_ASSET_PACK_STATE", it.message, it) }
    }

    Function("cancel") { packName: String ->
      stateOf(packName, manager.cancel(listOf(packName)))
    }

    AsyncFunction("removePack") { packName: String, promise: Promise ->
      manager.removePack(packName)
        .addOnSuccessListener { promise.resolve(null) }
        .addOnFailureListener { promise.reject("ERR_ASSET_PACK_REMOVE", it.message, it) }
    }

    /* Play's own dialog for cellular / large downloads (spec S32); resolves with the Activity result code. */
    AsyncFunction("showConfirmationDialog") { promise: Promise ->
      val activity = appContext.currentActivity ?: run {
        promise.reject("ERR_NO_ACTIVITY", "no foreground activity", null)
        return@AsyncFunction
      }
      manager.showConfirmationDialog(activity)
        .addOnSuccessListener { promise.resolve(it) }
        .addOnFailureListener { promise.reject("ERR_ASSET_PACK_CONFIRM", it.message, it) }
    }
  }

  @Synchronized
  private fun adopt(target: File, files: Map<String, String>): String? {
    if (!target.isDirectory && !target.mkdirs()) return null
    for ((name, source) in files) {
      val src = File(source)
      if (!src.exists()) return null
      val dest = File(target, name)
      if (dest.exists() && dest.length() == src.length()) continue
      dest.delete()
      try {
        Os.link(source, dest.path)
      } catch (_: ErrnoException) {
        val part = File(dest.path + ".part")
        try {
          src.copyTo(part, overwrite = true)
        } catch (_: Exception) {
          part.delete()
          return null
        }
        if (!part.renameTo(dest)) {
          part.delete()
          return null
        }
      }
    }
    return target.path
  }

  @Synchronized
  private fun append(piece: File, whole: File, at: Long): Long = RandomAccessFile(whole, "rw").use { out ->
    if (out.length() < at) throw IllegalStateException("${whole.name} ends at ${out.length()}, before $at")
    try {
      out.setLength(at)
      out.seek(at)
      piece.inputStream().use { input ->
        val buffer = ByteArray(4 * 1024 * 1024)
        while (true) {
          val n = input.read(buffer)
          if (n <= 0) break
          out.write(buffer, 0, n)
        }
      }
      out.fd.sync()
    } catch (e: IOException) {
      /* A full disk gets back the room of the piece that did not fit. */
      runCatching { out.setLength(at) }
      throw e
    }
    out.length()
  }

  private fun isBrokenLink(f: File): Boolean = try {
    Os.lstat(f.path); true
  } catch (e: ErrnoException) {
    false
  }

  private fun stateOf(packName: String, states: AssetPackStates): Map<String, Any?>? =
    states.packStates()[packName]?.let { stateOf(it) }

  private fun stateOf(it: AssetPackState): Map<String, Any?> =
    mapOf(
      "name" to it.name(),
      "status" to it.status(),
      "errorCode" to it.errorCode(),
      "bytesDownloaded" to it.bytesDownloaded().toDouble(),
      "totalBytes" to it.totalBytesToDownload().toDouble(),
    )

  companion object {
    const val PACK_STATE = "onPackState"
  }
}
