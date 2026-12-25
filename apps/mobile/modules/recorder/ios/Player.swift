import AVFoundation

/// Plays one recording at a time; everything here runs on `queue`.
final class Player: NSObject, AVAudioPlayerDelegate {
  enum Failure: Error { case refused }

  let queue = DispatchQueue(label: "com.inbornapp.recorder.player", qos: .userInitiated)
  private let report: (_ positionMs: Int, _ durationMs: Int, _ playing: Bool) -> Void
  private var player: AVAudioPlayer?
  private var file: URL?
  private var rate: Float = 1
  /// What was asked for; the system stops a player by itself and says so later.
  private var playing = false
  private var ticks = 0

  init(report: @escaping (_ positionMs: Int, _ durationMs: Int, _ playing: Bool) -> Void) {
    self.report = report
    super.init()
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(interrupted), name: AVAudioSession.interruptionNotification, object: nil)
    center.addObserver(self, selector: #selector(reset), name: AVAudioSession.mediaServicesWereResetNotification, object: nil)
  }

  func play(_ file: URL, _ fromMs: Int?) throws {
    let player = try open(file)
    if let fromMs { player.currentTime = Double(fromMs) / 1000 }
    try Session.take(.playing)
    guard player.play() else { throw Failure.refused }
    playing = true
    kick()
  }

  func pause() {
    halt()
    kick()
  }

  func seek(_ ms: Int) {
    player?.currentTime = Double(ms) / 1000
    kick()
  }

  func speed(_ value: Float) {
    rate = value
    player?.rate = value
  }

  func close() {
    ticks += 1
    halt()
    player = nil
    file = nil
  }

  private func open(_ file: URL) throws -> AVAudioPlayer {
    if let player, self.file == file { return player }
    close()
    let made = try AVAudioPlayer(contentsOf: file)
    made.delegate = self
    made.enableRate = true
    made.rate = rate
    player = made
    self.file = file
    return made
  }

  private func halt() {
    playing = false
    player?.pause()
    Session.drop(.playing)
  }

  private func kick() {
    ticks += 1
    tick(ticks)
  }

  private func tick(_ run: Int) {
    guard run == ticks, let player else { return }
    if player.isPlaying == playing { report(Self.ms(player.currentTime), Self.ms(player.duration), playing) }
    if playing { queue.asyncAfter(deadline: .now() + 0.2) { [weak self] in self?.tick(run) } }
  }

  func audioPlayerDidFinishPlaying(_ ended: AVAudioPlayer, successfully flag: Bool) {
    queue.async { [self] in
      guard ended === player, playing else { return }
      ticks += 1
      halt()
      report(Self.ms(ended.duration), Self.ms(ended.duration), false)
    }
  }

  @objc private func interrupted(_ note: Notification) {
    guard note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue else { return }
    queue.async { [self] in if playing { pause() } }
  }

  /// The system's audio service started over: the open player is dead, the next `play` makes a new one.
  @objc private func reset(_ note: Notification) {
    queue.async { [self] in
      guard player != nil else { return }
      pause()
      close()
    }
  }

  private static func ms(_ seconds: Double) -> Int { Int((seconds * 1000).rounded()) }
}
