import CoreGraphics

/** How much of a PDF page its pictures cover, 0 to 1. */
enum PageImages {
  private static let deepest = 12

  private final class Walk {
    let table: CGPDFOperatorTableRef
    var matrix = CGAffineTransform.identity
    var kept: [CGAffineTransform] = []
    var covered: CGFloat = 0
    /* The page and the forms around the current one: a form without resources of its own uses theirs. */
    private var contents: [CGPDFContentStreamRef] = []

    init(table: CGPDFOperatorTableRef) { self.table = table }

    /* A picture fills the unit square, so its size on the page is the determinant of the matrix. */
    func addPicture() { covered += abs(matrix.a * matrix.d - matrix.b * matrix.c) }

    func object(_ name: UnsafePointer<CChar>) -> CGPDFObjectRef? {
      for content in contents.reversed() { if let found = CGPDFContentStreamGetResource(content, "XObject", name) { return found } }
      return nil
    }

    func scan(_ content: CGPDFContentStreamRef) {
      contents.append(content)
      defer { contents.removeLast() }
      let scanner = CGPDFScannerCreate(content, table, Unmanaged.passUnretained(self).toOpaque())
      _ = CGPDFScannerScan(scanner)
      CGPDFScannerRelease(scanner)
    }

    func scanForm(_ stream: CGPDFStreamRef, _ dict: CGPDFDictionaryRef) {
      guard let parent = contents.last, contents.count <= PageImages.deepest else { return }
      var own: CGPDFDictionaryRef?
      _ = CGPDFDictionaryGetDictionary(dict, "Resources", &own)
      let content = CGPDFContentStreamCreateWithStream(stream, own ?? dict, parent)
      let outer = (matrix, kept)
      matrix = PageImages.formMatrix(dict).concatenating(matrix)
      kept = []
      scan(content)
      (matrix, kept) = outer
      CGPDFContentStreamRelease(content)
    }
  }

  static func share(_ page: CGPDFPage) -> Double {
    let sheet = page.getBoxRect(.cropBox)
    guard sheet.width > 0, sheet.height > 0, let table = CGPDFOperatorTableCreate() else { return 0 }
    defer { CGPDFOperatorTableRelease(table) }
    CGPDFOperatorTableSetCallback(table, "q") { _, info in
      guard let walk = PageImages.walk(info) else { return }
      walk.kept.append(walk.matrix)
    }
    CGPDFOperatorTableSetCallback(table, "Q") { _, info in
      guard let walk = PageImages.walk(info), let last = walk.kept.popLast() else { return }
      walk.matrix = last
    }
    CGPDFOperatorTableSetCallback(table, "cm") { scanner, info in
      guard let walk = PageImages.walk(info) else { return }
      var n = [CGPDFReal](repeating: 0, count: 6)
      for i in (0..<6).reversed() { guard CGPDFScannerPopNumber(scanner, &n[i]) else { return } }
      walk.matrix = CGAffineTransform(a: n[0], b: n[1], c: n[2], d: n[3], tx: n[4], ty: n[5]).concatenating(walk.matrix)
    }
    CGPDFOperatorTableSetCallback(table, "EI") { _, info in PageImages.walk(info)?.addPicture() }
    CGPDFOperatorTableSetCallback(table, "Do") { scanner, info in
      guard let walk = PageImages.walk(info) else { return }
      var name: UnsafePointer<CChar>?
      var stream: CGPDFStreamRef?
      var kind: UnsafePointer<CChar>?
      guard CGPDFScannerPopName(scanner, &name), let name,
        let object = walk.object(name),
        CGPDFObjectGetValue(object, .stream, &stream), let stream,
        let dict = CGPDFStreamGetDictionary(stream),
        CGPDFDictionaryGetName(dict, "Subtype", &kind), let kind
      else { return }
      switch String(cString: kind) {
      case "Image": walk.addPicture()
      case "Form": walk.scanForm(stream, dict)
      default: break
      }
    }
    let walk = Walk(table: table)
    let content = CGPDFContentStreamCreateWithPage(page)
    walk.scan(content)
    CGPDFContentStreamRelease(content)
    return Double(min(1, walk.covered / (sheet.width * sheet.height)))
  }

  private static func walk(_ info: UnsafeMutableRawPointer?) -> Walk? {
    info.map { Unmanaged<Walk>.fromOpaque($0).takeUnretainedValue() }
  }

  private static func formMatrix(_ dict: CGPDFDictionaryRef) -> CGAffineTransform {
    var array: CGPDFArrayRef?
    guard CGPDFDictionaryGetArray(dict, "Matrix", &array), let array, CGPDFArrayGetCount(array) == 6 else { return .identity }
    var n = [CGPDFReal](repeating: 0, count: 6)
    for i in 0..<6 { guard CGPDFArrayGetNumber(array, i, &n[i]) else { return .identity } }
    return CGAffineTransform(a: n[0], b: n[1], c: n[2], d: n[3], tx: n[4], ty: n[5])
  }
}
