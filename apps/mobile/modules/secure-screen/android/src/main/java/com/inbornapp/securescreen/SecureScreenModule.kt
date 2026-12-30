package com.inbornapp.securescreen

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import android.view.WindowManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** ClipDescription.EXTRA_IS_SENSITIVE by value: the constant is API 33, older phones ignore the extra. */
private const val SENSITIVE = "android.content.extra.IS_SENSITIVE"

/** FLAG_SECURE (spec §5.7): blanks the recents thumbnail and refuses screenshots/recordings, the user's own included. */
class SecureScreenModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SecureScreen")

    AsyncFunction("setSecure") { secure: Boolean, promise: Promise ->
      onWindow(promise) {
        if (secure) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
    }

    Function("isSecure") {
      val activity = appContext.currentActivity ?: return@Function false
      (activity.window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) != 0
    }

    Function("hidesInRecents") { Build.VERSION.SDK_INT >= 33 }

    AsyncFunction("setHiddenInRecents") { hidden: Boolean, promise: Promise ->
      onWindow(promise) { if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(!hidden) }
    }

    AsyncFunction("copyPrivately") { text: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val clip = ClipData.newPlainText("", text)
      clip.description.extras = PersistableBundle().apply { putBoolean(SENSITIVE, true) }
      (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
    }

    Function("isCaptured") { false }
  }

  private fun onWindow(promise: Promise, change: Activity.() -> Unit) {
    val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
    activity.runOnUiThread {
      activity.change()
      promise.resolve(null)
    }
  }
}
