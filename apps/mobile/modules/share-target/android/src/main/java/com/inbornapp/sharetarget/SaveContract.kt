package com.inbornapp.sharetarget

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.Serializable

internal data class SaveRequest(val name: String, val mimeType: String) : Serializable

/** The system asks where to keep a file; the app gets that one place and no storage permission. */
internal class SaveContract : AppContextActivityResultContract<SaveRequest, Uri?> {
  override fun createIntent(context: Context, input: SaveRequest): Intent =
    Intent(Intent.ACTION_CREATE_DOCUMENT)
      .addCategory(Intent.CATEGORY_OPENABLE)
      .setType(input.mimeType)
      .putExtra(Intent.EXTRA_TITLE, input.name)
      // Folders of cloud apps are left out: the button says "on this phone".
      .putExtra(Intent.EXTRA_LOCAL_ONLY, true)

  override fun parseResult(input: SaveRequest, resultCode: Int, intent: Intent?): Uri? =
    if (resultCode == Activity.RESULT_OK) intent?.data else null
}
