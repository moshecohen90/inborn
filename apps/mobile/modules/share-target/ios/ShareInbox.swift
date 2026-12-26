import Foundation

/// The App Group folder where the share extension leaves its copy of a shared file. The extension never deletes one.
struct ShareInbox {
  let folder: URL

  /// The copy at `address` and the still picture the extension makes of a film; an address outside this folder is not ours to delete.
  func release(_ address: String) throws {
    let file = (address.hasPrefix("file:") ? URL(string: address) : nil) ?? URL(fileURLWithPath: address)
    guard file.deletingLastPathComponent().resolvingSymlinksInPath().path == folder.resolvingSymlinksInPath().path else { return }
    let still = Data(file.lastPathComponent.utf8).base64EncodedString().replacingOccurrences(of: "==", with: "") + ".jpg"
    for left in [file, folder.appendingPathComponent(still)] where FileManager.default.fileExists(atPath: left.path) {
      try FileManager.default.removeItem(at: left)
    }
  }

  /// Every copy, or only those that arrived before `limit`. One that cannot be deleted does not keep the others.
  func clear(before limit: Date? = nil) throws {
    // A copy keeps the creation date of its original, so only the attribute date says when it arrived here.
    let keys: Set<URLResourceKey> = [.isRegularFileKey, .attributeModificationDateKey]
    var failure: Error?
    for file in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(keys), options: .skipsHiddenFiles) {
      guard let about = try? file.resourceValues(forKeys: keys), about.isRegularFile == true else { continue }
      if let limit, (about.attributeModificationDate ?? .distantFuture) >= limit { continue }
      do { try FileManager.default.removeItem(at: file) } catch { failure = error }
    }
    if let failure { throw failure }
  }
}
