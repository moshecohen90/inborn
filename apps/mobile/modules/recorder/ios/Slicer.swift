import Foundation

/// Cuts a growing recording into pieces the speech model takes, at the quietest moment of the allowed window.
enum Slicer {
  struct Slice {
    let endMs: Int
    let peakDb: Double
    let floorDb: Double
  }

  private static let frameMs = 20
  private static let frame = Wav.rate / 1000 * frameMs
  /// 300 ms: long enough to be a pause between words, not the closure of a consonant.
  private static let pauseFrames = 15

  /// Nil while the recording is still too short to choose a cut; `last` takes whatever is left.
  static func cut(_ source: URL, fromMs: Int, minMs: Int, maxMs: Int, last: Bool, out: URL) throws -> Slice? {
    let left = try Wav.durationMs(source) - fromMs
    if left <= 0 || (left < maxMs && !last) { return nil }
    let samples = try Wav.read(source, fromMs, fromMs + maxMs)
    let levels = levels(samples)
    if levels.isEmpty { return nil }
    let keep = last && left <= maxMs ? samples.count : quietest(levels, from: minMs / frameMs) * frame
    try Wav.write(out, samples[..<keep])
    let sorted = levels.sorted()
    return Slice(endMs: fromMs + keep * 1000 / Wav.rate, peakDb: sorted[sorted.count * 95 / 100], floorDb: sorted[sorted.count / 10])
  }

  static func db(_ samples: some Collection<Int16>) -> Double {
    let sum = samples.reduce(0.0) { $0 + Double($1) * Double($1) }
    return 20 * log10((sum / Double(samples.count)).squareRoot() / 32768 + 1e-6)
  }

  private static func levels(_ samples: [Int16]) -> [Double] {
    (0..<samples.count / frame).map { db(samples[$0 * frame..<($0 + 1) * frame]) }
  }

  private static func quietest(_ levels: [Double], from first: Int) -> Int {
    var best = levels.count
    var bestSum = Double.greatestFiniteMagnitude
    for i in stride(from: first, to: levels.count - pauseFrames, by: 1) {
      let sum = levels[i..<i + pauseFrames].reduce(0, +)
      if sum <= bestSum {
        bestSum = sum
        best = i + pauseFrames / 2
      }
    }
    return best
  }

  /// Bars for the scrubber: the loudest frame of each of `count` equal parts, 0..1.
  static func peaks(_ source: URL, _ count: Int) throws -> [Double] {
    let total = try Wav.durationMs(source)
    if total <= 0 { return [] }
    return try (0..<count).map { i in
      let from = total * i / count
      let part = try Wav.read(source, from, min(from + 2_000, total * (i + 1) / count + frameMs))
      let top = levels(part).max() ?? -60
      return min(max((top + 55) / 45, 0), 1)
    }
  }
}
