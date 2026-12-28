import Vision
import AppKit
// words.swift <locale> <picture...>: every text line with its box, and a box per word, in picture pixels, as JSON lines.
let a = CommandLine.arguments; let loc = a[1]
let L = ["en":"en-US","de":"de-DE","fr":"fr-FR","es":"es-ES","pt-BR":"pt-BR","ja":"ja-JP","ko":"ko-KR","zh-Hant":"zh-Hant"][loc]!
for p in a[2...] {
  guard let img = NSImage(contentsOfFile: p), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
  let W = Double(cg.width), H = Double(cg.height)
  let r = VNRecognizeTextRequest(); r.recognitionLevel = .accurate; r.recognitionLanguages = [L]; r.usesLanguageCorrection = false; r.minimumTextHeight = 0.006
  try! VNImageRequestHandler(cgImage: cg).perform([r])
  var out: [[String: Any]] = []
  func box(_ b: CGRect) -> [Int] { [Int(b.minX*W), Int((1-b.maxY)*H), Int(b.width*W), Int(b.height*H)] }
  for o in r.results ?? [] {
    guard let t = o.topCandidates(1).first else { continue }
    var ws: [[Any]] = []
    let s = t.string
    s.enumerateSubstrings(in: s.startIndex..., options: loc == "ja" || loc == "zh-Hant" ? .byComposedCharacterSequences : .byWords) { w, rg, _, _ in
      if let w = w, let q = try? t.boundingBox(for: rg) { ws.append([w] + box(q.boundingBox)) } }
    out.append(["t": s, "b": box(o.boundingBox), "w": ws])
  }
  print(String(data: try! JSONSerialization.data(withJSONObject: ["f": p, "lines": out], options: [.sortedKeys]), encoding: .utf8)!)
}
