package com.inbornapp.docextract

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.Build
import android.os.ParcelFileDescriptor
import com.googlecode.tesseract.android.TessBaseAPI
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.Executors

/**
 * PDF text + page images + OCR, all on the device (spec §5.5, §10.4 #30–31). pdfbox-android reads the text layer,
 * PdfRenderer rasterizes pages for OCR, Tesseract reads scans with the traineddata bundled in the APK.
 */
class DocExtractModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private class Opened(val file: File, val doc: PDDocument) {
    val filled by lazy { runCatching { FormFields.isFilled(doc) }.getOrDefault(false) }
  }

  private val opened = HashMap<String, Opened>()
  private val worker = Executors.newSingleThreadExecutor { r -> Thread(r, "doc-extract") }
  private val readers = HashMap<String, TessBaseAPI>()

  private fun path(uri: String): File = File(uri.removePrefix("file://"))

  override fun definition() = ModuleDefinition {
    Name("DocExtract")

    OnCreate { PDFBoxResourceLoader.init(context) }

    OnDestroy {
      for (o in opened.values) runCatching { o.doc.close() }
      opened.clear()
      for (reader in readers.values) reader.recycle()
      readers.clear()
    }

    AsyncFunction("openPdf") { uri: String, promise: Promise ->
      worker.execute {
        try {
          val file = path(uri)
          if (!file.exists() || file.length() == 0L) throw ExtractException("ERR_EMPTY", "file is empty")
          val doc = try {
            PDDocument.load(file)
          } catch (e: InvalidPasswordException) {
            throw ExtractException("ERR_ENCRYPTED", "password-protected PDF")
          } catch (e: Exception) {
            throw ExtractException("ERR_CORRUPT", e.message ?: "cannot parse PDF")
          }
          if (runCatching { FormFields.onlyForAdobe(doc) }.getOrDefault(false)) {
            doc.close()
            throw ExtractException("ERR_XFA", "the form opens only in Adobe Acrobat")
          }
          val id = UUID.randomUUID().toString()
          opened[id] = Opened(file, doc)
          promise.resolve(mapOf("id" to id, "pages" to doc.numberOfPages))
        } catch (e: ExtractException) {
          promise.reject(e.code, e.message, e)
        } catch (e: Throwable) {
          promise.reject("ERR_CORRUPT", e.message, e)
        }
      }
    }

    AsyncFunction("pageText") { id: String, index: Int, promise: Promise ->
      worker.execute {
        try {
          val o = opened[id] ?: throw ExtractException("ERR_CLOSED", "document not open")
          val page = PrintedPage()
          val text = page.read(o.doc, index)
          /* A broken form must not take the printed words with it. */
          val form = if (o.filled) runCatching { FormFields.read(o.doc, index) }.getOrNull() else null
          promise.resolve(mapOf("text" to text, "needsOcr" to text.isBlank(), "imageShare" to page.imageShare) + if (form != null) mapOf("form" to form) else emptyMap())
        } catch (e: ExtractException) {
          promise.reject(e.code, e.message, e)
        } catch (e: Throwable) {
          promise.reject("ERR_PAGE", e.message, e)
        }
      }
    }

    /* PdfRenderer opens the file by descriptor, independent of the pdfbox handle, so both can stay open. */
    AsyncFunction("renderPage") { id: String, index: Int, scale: Double, promise: Promise ->
      worker.execute {
        try {
          val o = opened[id] ?: throw ExtractException("ERR_CLOSED", "document not open")
          val pfd = ParcelFileDescriptor.open(o.file, ParcelFileDescriptor.MODE_READ_ONLY)
          val renderer = PdfRenderer(pfd)
          val page = renderer.openPage(index)
          val w = (page.width * scale).toInt().coerceIn(64, 4096)
          val h = (page.height * scale).toInt().coerceIn(64, 4096)
          val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
          Canvas(bitmap).drawColor(Color.WHITE)
          page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
          if (Build.VERSION.SDK_INT < DRAWS_FORMS) runCatching { FormFields.draw(o.doc.getPage(index), Canvas(bitmap)) }
          page.close()
          renderer.close()
          pfd.close()
          val out = File(context.cacheDir, "doc-extract-${id.take(8)}-$index.png")
          FileOutputStream(out).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
          bitmap.recycle()
          promise.resolve("file://${out.absolutePath}")
        } catch (e: ExtractException) {
          promise.reject(e.code, e.message, e)
        } catch (e: Throwable) {
          promise.reject("ERR_RENDER", e.message, e)
        }
      }
    }

    AsyncFunction("closePdf") { id: String, promise: Promise ->
      worker.execute {
        opened.remove(id)?.let { runCatching { it.doc.close() } }
        promise.resolve(null)
      }
    }

    AsyncFunction("ocrLanguages") { promise: Promise ->
      val bundled = bundledLanguages()
      promise.resolve(tessNames.filterValues { bundled.contains(it) }.keys.toList())
    }

    Function("ocrEngine") { "tesseract" }

    AsyncFunction("recognizeText") { imageUri: String, languages: List<String>, promise: Promise ->
      worker.execute {
        try {
          val available = bundledLanguages()
          val langs = languages.map { toTess(it) }.distinct().filter { available.contains(it) }.ifEmpty { available.filter { it == "eng" }.ifEmpty { available.take(1) } }
          if (langs.isEmpty()) throw ExtractException("ERR_NO_OCR", "no OCR language data bundled")
          /* With English beside them these languages lose digits and whole words of their own, and alone they garble English words: the page is read both ways. */
          val own = langs.firstOrNull { it in OWN_LETTERS }
          val apis = readersFor(if (own != null && langs.size > 1) listOf(own, langs.joinToString("+")) else listOf(langs.joinToString("+")))
          val bitmap = android.graphics.BitmapFactory.decodeFile(path(imageUri).absolutePath) ?: throw ExtractException("ERR_IMAGE", "cannot decode image")
          val lit = unframed(evenLight(bitmap))
          bitmap.recycle()
          val read = readPhoto(apis, lit, if (own != null && "eng" in available) ({ readerFor("eng", TessBaseAPI.PageSegMode.PSM_SINGLE_LINE) }) else null)
          promise.resolve(mapOf("text" to read.text, "confidence" to read.confidence, "pieces" to read.pieces()))
          lit.recycle()
        } catch (e: ExtractException) {
          promise.reject(e.code, e.message, e)
        } catch (e: Throwable) {
          promise.reject("ERR_OCR", e.message, e)
        }
      }
    }
  }

  /** Our language tags and what Tesseract calls the same languages; one entry per file in ocr-files.json. */
  private val tessNames = mapOf(
    "en" to "eng", "he" to "heb", "de" to "deu", "fr" to "fra", "es" to "spa", "pt" to "por", "ja" to "jpn", "ko" to "kor", "zh" to "chi_tra",
  )

  private fun toTess(tag: String): String = tag.lowercase().split("-")[0].let { tessNames[if (it == "iw") "he" else it] ?: it }

  /* Language files ship as APK assets (never downloaded); Tesseract needs them on disk, so each is copied the first time a page asks for it. */
  private fun tessDataDir(langs: String): File {
    val dir = File(context.filesDir, "tessdata")
    if (!dir.exists()) dir.mkdirs()
    for (lang in langs.split("+")) {
      val target = File(dir, "$lang.traineddata")
      if (target.exists()) continue
      /* A copy cut short by a full disk or a killed app must never pass for the whole file. */
      val part = File(dir, "$lang.part")
      context.assets.open("tessdata/$lang.traineddata").use { input -> FileOutputStream(part).use { input.copyTo(it) } }
      if (!part.renameTo(target)) throw ExtractException("ERR_NO_OCR", "cannot keep the language file for $lang")
    }
    return dir
  }

  private fun bundledLanguages(): List<String> =
    (context.assets.list("tessdata") ?: emptyArray()).filter { it.endsWith(".traineddata") }.map { it.removeSuffix(".traineddata") }.sorted()

  private fun readersFor(wanted: List<String>): List<TessBaseAPI> {
    for (langs in readers.keys - wanted.toSet()) readers.remove(langs)?.recycle()
    return wanted.map { langs -> readers.getOrPut(langs) { readerFor(langs) } }
  }

  /* PSM_AUTO looks for columns, and in doing so drops the left end of lines and whole cells of a table without a sign. */
  private fun readerFor(langs: String, mode: Int = TessBaseAPI.PageSegMode.PSM_SINGLE_COLUMN): TessBaseAPI {
    val api = TessBaseAPI()
    val dataDir = tessDataDir(langs)
    if (!api.init(dataDir.parentFile!!.absolutePath, langs)) throw ExtractException("ERR_NO_OCR", "tesseract init failed for $langs")
    api.pageSegMode = mode
    return api
  }
}

/* From this version on Android draws the fields of a form with the page. */
private const val DRAWS_FORMS = 35

private val OWN_LETTERS = setOf("jpn", "kor", "chi_tra")

class ExtractException(val code: String, message: String) : Exception(message)
