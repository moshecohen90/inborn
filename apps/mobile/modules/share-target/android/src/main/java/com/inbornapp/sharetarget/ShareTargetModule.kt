package com.inbornapp.sharetarget

import android.app.Activity
import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Share target (spec §7.7): ACTION_SEND text or one file into the app, ACTION_PROCESS_TEXT through ProcessTextActivity.
 * A file is passed on as the sender's own address: the grant lasts as long as the activity, and a long video copied here would hold up the screen.
 */
class ShareTargetModule : Module() {
  private lateinit var saver: AppContextActivityResultLauncher<SaveRequest, Uri?>

  override fun definition() = ModuleDefinition {
    Name("ShareTarget")

    Events("onShare")

    /** The item that launched the app (cold start), consumed once. */
    Function("consumePending") {
      PendingShare.take() ?: appContext.currentActivity?.let { activity ->
        val intent = activity.intent ?: return@let null
        payloadOf(activity, intent)?.also { activity.intent = Intent(Intent.ACTION_MAIN) }
      }
    }

    /** "Replace" hands the text back to the app that selected it and steps aside; null cancels and stays. */
    Function("finishProcessText") { text: String? ->
      val done = PendingShare.finishProcessText(text)
      if (done && text != null) appContext.currentActivity?.moveTaskToBack(true)
      done
    }

    Function("hasProcessText") { PendingShare.hasProcessText() }

    /** What the document provider calls a picked content:// item (OpenableColumns); the URI's last segment is only an id. */
    Function("contentMeta") { uri: String ->
      val resolver = (appContext.currentActivity ?: appContext.reactContext)?.contentResolver ?: return@Function null
      val (name, type) = metaOf(resolver, Uri.parse(uri))
      if (name == null && type == null) null else mapOf("name" to name, "mimeType" to type)
    }

    RegisterActivityContracts { saver = registerForActivityResult(SaveContract()) }

    /** Copies a file of the app to where the person says; false when they leave the picker. */
    AsyncFunction("saveFile") Coroutine { uri: String, name: String, mimeType: String ->
      val target = saver.launch(SaveRequest(name, mimeType)) ?: return@Coroutine false
      withContext(Dispatchers.IO) { save(File(requireNotNull(Uri.parse(uri).path)), target) }
      true
    }

    OnNewIntent { intent ->
      val activity = appContext.currentActivity
      val payload = (if (activity != null) payloadOf(activity, intent) else null) ?: PendingShare.take()
      if (payload != null) sendEvent("onShare", payload)
    }
  }

  private fun save(source: File, target: Uri) {
    val resolver = (appContext.reactContext ?: throw Exceptions.ReactContextLost()).contentResolver
    try {
      val output = resolver.openOutputStream(target) ?: throw IOException("no output")
      output.use { o -> source.inputStream().use { it.copyTo(o) } }
    } catch (e: Exception) {
      // Half a file under the right name would pass for the document.
      runCatching { DocumentsContract.deleteDocument(resolver, target) }
      throw e
    }
  }

  private fun payloadOf(activity: Activity, intent: Intent): Map<String, Any?>? {
    if (intent.action != Intent.ACTION_SEND) return null
    val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.takeIf { it.isNotBlank() }
    val stream: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_STREAM)
    val file = stream?.takeIf { it.scheme == ContentResolver.SCHEME_CONTENT }?.let {
      val (name, type) = metaOf(activity.contentResolver, it)
      mapOf("uri" to it.toString(), "name" to (name ?: it.lastPathSegment), "mimeType" to (type ?: intent.type))
    }
    return when {
      file != null -> mapOf("kind" to "files", "files" to listOf(file), "text" to text)
      text != null -> mapOf("kind" to "text", "text" to text)
      else -> null
    }
  }

  private fun metaOf(resolver: ContentResolver, uri: Uri): Pair<String?, String?> {
    val name = runCatching {
      resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    }.getOrNull()
    return name to runCatching { resolver.getType(uri) }.getOrNull()
  }
}
