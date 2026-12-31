import PDFKit

/** What people filled into a PDF: the fields of its form and the notes typed over a page, read from the file itself because PDFKit keeps some values to itself. */
enum FormFields {
  private static let readOnly = 1
  private static let multiline = 1 << 12
  private static let password = 1 << 13
  private static let pushButton = 1 << 16
  private static let fileSelect = 1 << 20
  private static let hidden = 1 << 1
  private static let noView = 1 << 5
  /* A damaged file can name a field as its own parent. */
  private static let deepest = 12

  struct Field {
    let kind: String
    let value: String
    let on: Bool
    let options: [(value: String, text: String)]
    let label: String
    let multiline: Bool
    let rect: CGRect
    /** Holds only what the form came with. */
    let untouched: Bool
    var filled: Bool { !untouched && (on || !value.isEmpty) }
  }

  /** A form that keeps its pages in Adobe's own format shows nothing but "please wait" anywhere else. */
  static func onlyForAdobe(_ doc: PDFDocument) -> Bool {
    var form: CGPDFDictionaryRef?
    var xfa: CGPDFObjectRef?
    var rendered: CGPDFBoolean = 0
    guard let catalog = doc.documentRef?.catalog, CGPDFDictionaryGetBoolean(catalog, "NeedsRendering", &rendered), rendered != 0,
      CGPDFDictionaryGetDictionary(catalog, "AcroForm", &form), let form, CGPDFDictionaryGetObject(form, "XFA", &xfa)
    else { return false }
    return !(0..<doc.pageCount).contains { i in doc.page(at: i).map { !fields($0).isEmpty } ?? false }
  }

  static func isFilled(_ doc: PDFDocument) -> Bool {
    (0..<doc.pageCount).contains { i in doc.page(at: i).map { fields($0).contains { $0.filled } } ?? false }
  }

  static func fields(_ page: PDFPage) -> [Field] {
    var annotations: CGPDFArrayRef?
    guard let dict = page.pageRef?.dictionary, CGPDFDictionaryGetArray(dict, "Annots", &annotations), let annotations else { return [] }
    return (0..<CGPDFArrayGetCount(annotations)).compactMap { i in
      var one: CGPDFDictionaryRef?
      guard CGPDFArrayGetDictionary(annotations, i, &one), let one else { return nil }
      return field(one)
    }
  }

  private static func field(_ d: CGPDFDictionaryRef) -> Field? {
    var flags: CGPDFInteger = 0
    _ = CGPDFDictionaryGetInteger(d, "F", &flags)
    guard flags & (hidden | noView) == 0, let rect = rect(d) else { return nil }
    let kind = name(d, "Subtype")
    if kind == "FreeText" {
      guard let note = object(d, "Contents").map(text), !note.isEmpty else { return nil }
      return Field(kind: "text", value: note, on: false, options: [], label: "", multiline: true, rect: rect, untouched: false)
    }
    guard kind == "Widget", let type = inherited(d, "FT").flatMap(nameOf) else { return nil }
    var bits: CGPDFInteger = 0
    if let found = inherited(d, "Ff") { _ = CGPDFObjectGetValue(found, .integer, &bits) }
    let label = inherited(d, "TU").map(text) ?? ""
    let kept = inherited(d, "V")
    let given = inherited(d, "DV")
    switch type {
    case "Btn":
      guard bits & pushButton == 0 else { return nil }
      let state = name(d, "AS") ?? kept.flatMap(nameOf) ?? "Off"
      return Field(kind: "tick", value: "", on: state != "Off" && !state.isEmpty, options: [], label: label, multiline: false, rect: rect, untouched: given.flatMap(nameOf) == state)
    case "Tx":
      guard bits & (password | fileSelect) == 0, bits & readOnly == 0 || !isBarcode(label + "\n" + (inherited(d, "T").map(text) ?? "")) else { return nil }
      let value = kept.map(text) ?? ""
      return Field(kind: "text", value: value, on: false, options: [], label: label, multiline: bits & multiline != 0, rect: rect, untouched: given.map(text) == value)
    case "Ch":
      let value = kept.map(text) ?? ""
      return Field(kind: "choice", value: value, on: false, options: inherited(d, "Opt").map(options) ?? [], label: label, multiline: false, rect: rect, untouched: given.map(text) == value)
    default: return nil
    }
  }

  /** The code printed in the margin of an official form is written by the form itself, for a machine. */
  private static func isBarcode(_ names: String) -> Bool { names.range(of: "bar ?code|pdf417", options: [.regularExpression, .caseInsensitive]) != nil }

  private static func object(_ d: CGPDFDictionaryRef, _ key: String) -> CGPDFObjectRef? {
    var found: CGPDFObjectRef?
    return CGPDFDictionaryGetObject(d, key, &found) ? found : nil
  }

  private static func inherited(_ start: CGPDFDictionaryRef, _ key: String) -> CGPDFObjectRef? {
    var d = start
    for _ in 0..<deepest {
      if let found = object(d, key) { return found }
      var parent: CGPDFDictionaryRef?
      guard CGPDFDictionaryGetDictionary(d, "Parent", &parent), let parent else { return nil }
      d = parent
    }
    return nil
  }

  private static func nameOf(_ o: CGPDFObjectRef) -> String? {
    var found: UnsafePointer<CChar>?
    return CGPDFObjectGetValue(o, .name, &found) ? found.map { String(cString: $0) } : nil
  }

  private static func name(_ d: CGPDFDictionaryRef, _ key: String) -> String? { object(d, key).flatMap(nameOf) }

  /** A value is a string, a stream when it is long, or a list when several options were chosen. */
  private static func text(_ o: CGPDFObjectRef) -> String {
    switch CGPDFObjectGetType(o) {
    case .string:
      var found: CGPDFStringRef?
      guard CGPDFObjectGetValue(o, .string, &found), let found else { return "" }
      /* CoreGraphics takes the newer UTF-8 strings for Latin letters. */
      if let bytes = CGPDFStringGetBytePtr(found), case let raw = Data(bytes: bytes, count: CGPDFStringGetLength(found)), raw.starts(with: [0xEF, 0xBB, 0xBF]), let read = String(data: raw, encoding: .utf8) { return tidy(read) }
      return tidy(CGPDFStringCopyTextString(found).map { $0 as String } ?? "")
    case .name: return tidy(nameOf(o) ?? "")
    case .stream:
      var found: CGPDFStreamRef?
      var format = CGPDFDataFormat.raw
      guard CGPDFObjectGetValue(o, .stream, &found), let found, let data = CGPDFStreamCopyData(found, &format) as Data? else { return "" }
      let wide = data.starts(with: [0xFE, 0xFF]) || data.starts(with: [0xFF, 0xFE])
      return tidy(String(data: data, encoding: wide ? .utf16 : .utf8) ?? String(data: data, encoding: .isoLatin1) ?? "")
    case .array:
      var found: CGPDFArrayRef?
      guard CGPDFObjectGetValue(o, .array, &found), let found else { return "" }
      return objects(found).map(text).filter { !$0.isEmpty }.joined(separator: "\n")
    default: return ""
    }
  }

  private static func tidy(_ s: String) -> String {
    s.replacingOccurrences(of: "\u{0}", with: "").replacingOccurrences(of: "\u{FEFF}", with: "").trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private static func objects(_ a: CGPDFArrayRef) -> [CGPDFObjectRef] {
    (0..<CGPDFArrayGetCount(a)).compactMap { i in
      var o: CGPDFObjectRef?
      return CGPDFArrayGetObject(a, i, &o) ? o : nil
    }
  }

  /** Each option is its text alone, or what the file keeps with what the person reads. */
  private static func options(_ o: CGPDFObjectRef) -> [(value: String, text: String)] {
    var list: CGPDFArrayRef?
    guard CGPDFObjectGetValue(o, .array, &list), let list else { return [] }
    return objects(list).compactMap { one in
      var pair: CGPDFArrayRef?
      guard CGPDFObjectGetValue(one, .array, &pair), let pair else { return nil }
      let both = objects(pair).map(text)
      return both.count > 1 ? (both[0], both[1]) : nil
    }
  }

  private static func rect(_ d: CGPDFDictionaryRef) -> CGRect? {
    var array: CGPDFArrayRef?
    guard CGPDFDictionaryGetArray(d, "Rect", &array), let array, CGPDFArrayGetCount(array) == 4 else { return nil }
    var n = [CGPDFReal](repeating: 0, count: 4)
    for i in 0..<4 { guard CGPDFArrayGetNumber(array, i, &n[i]) else { return nil } }
    let r = CGRect(x: min(n[0], n[2]), y: min(n[1], n[3]), width: abs(n[2] - n[0]), height: abs(n[3] - n[1]))
    return r.width > 0 && r.height > 0 ? r : nil
  }

  /** The fields of a page with its printed lines word by word, all as shares of the page as it is shown, from the top left; nil for a page that has none. */
  static func read(_ page: PDFPage) -> [String: Any]? {
    let fields = fields(page)
    if fields.isEmpty { return nil }
    let turned = page.transform(for: .mediaBox)
    let sheet = page.bounds(for: .mediaBox).applying(turned)
    func place(_ box: CGRect) -> [String: Any] {
      let b = box.applying(turned)
      return ["x": Double((b.minX - sheet.minX) / sheet.width), "y": Double((sheet.maxY - b.maxY) / sheet.height), "width": Double(b.width / sheet.width), "height": Double(b.height / sheet.height)]
    }
    let all = (page.string ?? "") as NSString
    let word = try? NSRegularExpression(pattern: "\\S+")
    let lines = (page.selection(for: page.bounds(for: .mediaBox))?.selectionsByLine() ?? []).compactMap { line -> [String: Any]? in
      guard let text = line.string?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return nil }
      var words: [[String: Any]] = []
      for n in 0..<line.numberOfTextRanges(on: page) {
        let range = NSIntersectionRange(line.range(at: n, on: page), NSRange(location: 0, length: all.length))
        for found in word?.matches(in: all as String, range: range) ?? [] {
          guard let box = page.selection(for: found.range)?.bounds(for: page) else { continue }
          let at = place(box)
          words.append(["text": all.substring(with: found.range), "x": at["x"]!, "width": at["width"]!])
        }
      }
      return place(line.bounds(for: page)).merging(["text": text, "words": words]) { $1 }
    }
    let filled = fields.map { f -> [String: Any] in
      var one = place(f.rect)
      one["kind"] = f.kind
      one["value"] = f.value
      one["label"] = f.label
      one["multiline"] = f.multiline
      if f.kind == "tick" { one["on"] = f.on }
      if !f.options.isEmpty { one["options"] = f.options.map { ["value": $0.value, "text": $0.text] } }
      return one
    }
    return ["lines": lines, "fields": filled]
  }
}
