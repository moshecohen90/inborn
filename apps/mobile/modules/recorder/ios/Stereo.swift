import Foundation

/// Two channels as one voice. Some cables and recorders write one side upside down, and adding such a pair leaves
/// silence. The two sides being each other's opposite gives it away, and then the right one is subtracted (as in Stereo.kt).
struct Stereo {
  private static let memorySeconds = 2.0
  private static let opposite = -0.6

  private let memory: Double
  private var left = 0.0
  private var right = 0.0
  private var both = 0.0
  private var flipped = false

  init(rate: Int) { memory = Self.memorySeconds * Double(rate) }

  /// The share of left and right in the next piece, given as left and right in turn.
  mutating func weights(_ samples: [Int16]) -> [Float] {
    let fade = exp(-Double(samples.count / 2) / memory)
    left *= fade
    right *= fade
    both *= fade
    for i in stride(from: 0, to: samples.count - 1, by: 2) {
      let l = Double(samples[i])
      let r = Double(samples[i + 1])
      left += l * l
      right += r * r
      both += l * r
    }
    // Silence gives NaN, which changes nothing.
    let alike = both / (left * right).squareRoot()
    if alike < Self.opposite { flipped = true }
    if alike > 0 { flipped = false }
    return [0.5, flipped ? -0.5 : 0.5]
  }
}
