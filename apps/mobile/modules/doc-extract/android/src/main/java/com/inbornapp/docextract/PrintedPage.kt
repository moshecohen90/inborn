package com.inbornapp.docextract

import com.tom_roush.pdfbox.contentstream.operator.Operator
import com.tom_roush.pdfbox.cos.COSBase
import com.tom_roush.pdfbox.cos.COSName
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import kotlin.math.abs

/** One page's printed text and, from the same pass, how much of the page its pictures cover (0 to 1). */
internal class PrintedPage : PDFTextStripper() {
  private var covered = 0.0

  var imageShare = 0.0
    private set

  fun read(doc: PDDocument, index: Int): String {
    covered = 0.0
    startPage = index + 1
    endPage = index + 1
    sortByPosition = true
    val text = getText(doc)
    val sheet = doc.getPage(index).cropBox
    val area = sheet.width.toDouble() * sheet.height
    imageShare = if (area > 0) (covered / area).coerceIn(0.0, 1.0) else 0.0
    return text
  }

  /* Forms are walked by the stripper itself, so a picture inside one arrives here with its place on the page. */
  override fun processOperator(operator: Operator, operands: MutableList<COSBase>) {
    when (operator.name) {
      "BI" -> addPicture()
      "Do" -> {
        val name = operands.firstOrNull()
        if (name is COSName && resources?.isImageXObject(name) == true) addPicture()
      }
    }
    super.processOperator(operator, operands)
  }

  /* A picture fills the unit square, so its size on the page is the determinant of the matrix. */
  private fun addPicture() {
    val m = graphicsState?.currentTransformationMatrix ?: return
    covered += abs(m.getValue(0, 0).toDouble() * m.getValue(1, 1) - m.getValue(0, 1).toDouble() * m.getValue(1, 0))
  }
}
