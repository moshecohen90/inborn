import Foundation

/// The one recording of the process. It does not belong to the JavaScript side: that can start over while the phone is
/// locked, and the audio keeps reaching the disk.
final class Recorder {
  enum Phase: String { case idle, recording, paused }
  enum Failure: Error { case busy, space }

  struct Snapshot {
    var phase = Phase.idle
    var file: URL?
    var durationMs = 0
    /// Another app (a call) holds the microphone, and nothing is kept until it is given back.
    var silenced = false
    /// Why the last recording ended when it was not the user: "space" or "microphone".
    var endedBy: String?
  }

  /// What belongs to one recording; touched only on `queue`.
  private final class Take {
    let file: URL
    let out: FileHandle
    var written = 0
    var frames = 0
    /// Seconds since the last frame, and how many times the microphone was opened again without giving one.
    var quiet = 0
    var deaf = 0
    var interrupted = false
    var ending = false

    init(_ file: URL, _ out: FileHandle) {
      self.file = file
      self.out = out
    }
  }

  static let shared = Recorder()

  /// Below this the phone itself starts to fail, so the recording ends while it can still be saved.
  private static let minFreeBytes = 40 * 1024 * 1024
  /// How long the app has, after a recording ends, to say whether it goes on to write it out.
  private static let handover = 20.0

  let queue = DispatchQueue(label: "com.inbornapp.recorder", qos: .userInteractive)
  private let hold = Hold("inborn.recorded")
  private let lock = NSLock()
  private var now = Snapshot()
  private var onLevel: (Double, Int) -> Void = { _, _ in }
  private var onState: () -> Void = {}
  private var take: Take?
  private lazy var microphone = Microphone(
    onFrame: { [unowned self] frame in queue.async { self.write(frame) } },
    onChange: { [unowned self] change in queue.async { self.follow(change) } })

  var snapshot: Snapshot { lock.withLock { now } }

  func listen(onLevel: @escaping (Double, Int) -> Void, onState: @escaping () -> Void) {
    lock.withLock {
      self.onLevel = onLevel
      self.onState = onState
    }
  }

  /// Call on `queue`.
  func start(_ file: URL) throws {
    guard take == nil else { throw Failure.busy }
    guard Self.freeBytes(file) >= Self.minFreeBytes * 2 else { throw Failure.space }
    try microphone.open()
    do {
      take = Take(file, try Wav.create(file))
    } catch {
      microphone.close()
      throw error
    }
    hold.drop()
    set { $0 = Snapshot(phase: .recording, file: file) }
    watch(take)
  }

  func pause() { move(.recording, .paused) }
  func resume() { move(.paused, .recording) }

  /// Call on `queue`; `done` comes once the last frame is on disk and the file is whole.
  func stop(_ done: @escaping () -> Void) {
    end(nil)
    queue.async(execute: done)
  }

  private func move(_ from: Phase, _ to: Phase) {
    let moved = lock.withLock {
      guard now.phase == from else { return false }
      now.phase = to
      now.silenced = false
      return true
    }
    guard moved else { return }
    lock.withLock { onState }()
    queue.async { self.settle() }
  }

  /// A pause gives the microphone back, so the system's recording mark goes out while nothing is being kept.
  private func settle() {
    guard let take, !take.ending else { return }
    take.interrupted = false
    take.deaf = 0
    if snapshot.phase == .paused {
      microphone.close()
      hold.drop()
    } else if !microphone.isOpen {
      reopen(take)
    }
  }

  private func follow(_ change: Microphone.Change) {
    guard let take, !take.ending, snapshot.phase == .recording else { return }
    switch change {
    case .taken:
      take.interrupted = true
      // Without sound iOS suspends the app within seconds; most interruptions are over before this hold is.
      hold.take()
      microphone.hush()
      set { $0.silenced = true }
    case .givenBack(let resume):
      guard take.interrupted else { return }
      take.interrupted = false
      if resume { reopen(take) } else { pause() }
    case .reset:
      take.interrupted = false
      reopen(take)
    case .appOpened:
      // iOS does not promise to say that an interruption is over.
      take.interrupted = false
      if !microphone.isOpen { reopen(take) }
    }
  }

  private func reopen(_ take: Take) {
    take.quiet = 0
    microphone.hush()
    do {
      try microphone.open()
      hold.drop()
    } catch {
      if !snapshot.silenced { set { $0.silenced = true } }
    }
  }

  private func write(_ frame: Data) {
    guard let take else { return }
    do {
      try take.out.write(contentsOf: frame)
    } catch {
      return end("space")
    }
    take.written += frame.count
    take.frames += 1
    take.quiet = 0
    take.deaf = 0
    let durationMs = take.written / Wav.bytesPerMs
    lock.withLock { now.durationMs = durationMs }
    if snapshot.silenced, microphone.isOpen { set { $0.silenced = false } }
    lock.withLock { onLevel }(frame.withUnsafeBytes { Slicer.db($0.bindMemory(to: Int16.self)) }, durationMs)
    if take.frames % 20 == 0 { try? take.out.synchronize() }
    if take.frames % 100 == 0, Self.freeBytes(take.file) < Self.minFreeBytes { end("space") }
  }

  /// A lost microphone gives no error, only no more frames.
  private func watch(_ watched: Take?) {
    queue.asyncAfter(deadline: .now() + 1) { [self] in
      guard let take, take === watched, !take.ending else { return }
      check(take)
      watch(take)
    }
  }

  private func check(_ take: Take) {
    guard snapshot.phase == .recording, !take.interrupted else { return }
    take.quiet += 1
    guard take.quiet > 1 else { return }
    if microphone.isOpen {
      take.deaf += 1
      if take.deaf > 5 { return end("microphone") }
    }
    reopen(take)
  }

  private func end(_ reason: String?) {
    guard let take, !take.ending else { return }
    take.ending = true
    // Before the microphone goes: from then on nothing else keeps a locked phone from suspending the app.
    hold.take()
    microphone.close()
    // The last frames are already waiting on this queue.
    queue.async { self.seal(take, reason) }
  }

  private func seal(_ take: Take, _ reason: String?) {
    try? take.out.synchronize()
    try? take.out.close()
    try? Wav.seal(take.file)
    self.take = nil
    let durationMs = (try? Wav.durationMs(take.file)) ?? snapshot.durationMs
    set { $0 = Snapshot(file: take.file, durationMs: durationMs, endedBy: reason) }
    queue.asyncAfter(deadline: .now() + Self.handover) { [self] in
      if self.take == nil { hold.drop() }
    }
  }

  private func set(_ change: (inout Snapshot) -> Void) {
    lock.withLock { change(&now) }
    lock.withLock { onState }()
  }

  private static func freeBytes(_ file: URL) -> Int {
    let disk = try? FileManager.default.attributesOfFileSystem(forPath: file.deletingLastPathComponent().path)
    return disk?[.systemFreeSize] as? Int ?? .max
  }
}
