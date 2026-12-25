import UIKit

/// The half minute iOS gives an app that has left the screen.
final class Hold {
  private let name: String
  private let lock = NSLock()
  private var task = UIBackgroundTaskIdentifier.invalid

  init(_ name: String) { self.name = name }

  /// False when the system gives nothing.
  @discardableResult
  func take() -> Bool {
    // Held across the call, so a hold that runs out at once is stored before `drop` looks for it.
    lock.lock()
    defer { lock.unlock() }
    if task == .invalid {
      task = UIApplication.shared.beginBackgroundTask(withName: name) { [weak self] in self?.drop() }
    }
    return task != .invalid
  }

  func drop() {
    lock.lock()
    defer { lock.unlock() }
    if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
    task = .invalid
  }
}
