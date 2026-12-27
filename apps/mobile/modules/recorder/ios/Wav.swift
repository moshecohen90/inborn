import Foundation

/// 16 kHz mono PCM16 WAV: what the speech models read, and a file whose audio survives a crash at any byte.
enum Wav {
  static let rate = 16_000
  static let headerBytes = 44
  static let bytesPerMs = rate * 2 / 1000

  static func header(_ dataBytes: Int) -> Data {
    let size = UInt32(min(dataBytes, Int(UInt32.max) - headerBytes))
    var out = Data()
    func put<T: FixedWidthInteger>(_ value: T) { withUnsafeBytes(of: value.littleEndian) { out.append(contentsOf: $0) } }
    out.append(contentsOf: "RIFF".utf8)
    put(size + UInt32(headerBytes - 8))
    out.append(contentsOf: "WAVEfmt ".utf8)
    put(UInt32(16))
    put(UInt16(1))
    put(UInt16(1))
    put(UInt32(rate))
    put(UInt32(rate * 2))
    put(UInt16(2))
    put(UInt16(16))
    out.append(contentsOf: "data".utf8)
    put(size)
    return out
  }

  /// The length on disk, not the header's: a recording cut by a crash still carries the header it was opened with.
  /// Throws when the disk does not answer, so a recording never passes for an empty one.
  static func dataBytes(_ file: URL) throws -> Int {
    guard let size = try FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int else { throw CocoaError(.fileReadUnknown) }
    return max(0, size - headerBytes) & ~1
  }

  static func durationMs(_ file: URL) throws -> Int { try dataBytes(file) / bytesPerMs }

  /// An empty recording, open at its end.
  static func create(_ file: URL) throws -> FileHandle {
    try put(header(0), file)
    let out = try FileHandle(forWritingTo: file)
    try out.seekToEnd()
    return out
  }

  static func write(_ file: URL, _ samples: ArraySlice<Int16>) throws {
    let body = samples.withUnsafeBytes { Data($0) }
    try put(header(body.count) + body, file)
  }

  private static func put(_ contents: Data, _ file: URL) throws {
    // Not `.completeUnlessOpen`: the slicer and `seal` open the file again while the phone is locked.
    let made = FileManager.default.createFile(
      atPath: file.path, contents: contents, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
    guard made else { throw CocoaError(.fileWriteUnknown) }
  }

  static func seal(_ file: URL) throws {
    let out = try FileHandle(forWritingTo: file)
    defer { try? out.close() }
    try out.write(contentsOf: header(try dataBytes(file)))
  }

  static func read(_ file: URL, _ fromMs: Int, _ toMs: Int) throws -> [Int16] {
    let total = try dataBytes(file)
    let start = min(max(fromMs * bytesPerMs, 0), total)
    let end = min(max(toMs * bytesPerMs, start), total)
    let input = try FileHandle(forReadingFrom: file)
    defer { try? input.close() }
    try input.seek(toOffset: UInt64(headerBytes + start))
    let bytes = try input.read(upToCount: end - start) ?? Data()
    return [Int16](unsafeUninitializedCapacity: bytes.count / 2) { buffer, count in
      count = bytes.copyBytes(to: buffer) / 2
    }
  }
}
