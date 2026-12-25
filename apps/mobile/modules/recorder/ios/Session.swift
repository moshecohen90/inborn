import AVFoundation

/// The app's one audio session: a recording sets its terms, playback alone gets simpler ones, and the sound of other
/// apps comes back when neither is left.
enum Session {
  enum Use { case recording, playing }

  private static let lock = NSLock()
  private static var uses: Set<Use> = []

  static func take(_ use: Use) throws {
    lock.lock()
    defer { lock.unlock() }
    uses.insert(use)
    do {
      try settle()
    } catch {
      uses.remove(use)
      throw error
    }
  }

  static func drop(_ use: Use) {
    lock.lock()
    defer { lock.unlock() }
    if uses.remove(use) != nil { try? settle() }
  }

  private static func settle() throws {
    let session = AVAudioSession.sharedInstance()
    if uses.isEmpty { return try session.setActive(false, options: .notifyOthersOnDeactivation) }
    if uses.contains(.recording) {
      // Not mixable: iOS refuses to start a mixable recording from the background, so none would go on after a call.
      // No hands-free Bluetooth: as on Android the phone hears the room, whichever headphones come and go.
      try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP])
    } else {
      try session.setCategory(.playback, mode: .spokenAudio)
    }
    try? session.setPrefersNoInterruptionsFromSystemAlerts(uses.contains(.recording))
    try? session.setPrefersInterruptionOnRouteDisconnect(!uses.contains(.recording))
    try session.setActive(true)
  }
}
