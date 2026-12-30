import AVFoundation
import UIKit

/// The phone's microphone as frames of 100 ms in the format of `Wav`; the system converts from whatever the hardware gives.
final class Microphone {
  enum Failure: Error { case denied }

  enum Change {
    /// A call or another app has the microphone; the session is no longer ours.
    case taken
    case givenBack(resume: Bool)
    /// The system's audio service started over, and everything opened before is dead.
    case reset
    case appOpened
  }

  private static let buffers = 4

  private let onFrame: (Data) -> Void
  /// Not the caller's queue: stopping waits for the callbacks that are still under way.
  private let frames = DispatchQueue(label: "com.inbornapp.recorder.microphone", qos: .userInteractive)
  private var input: AudioQueueRef?

  var isOpen: Bool { input != nil }

  init(onFrame: @escaping (Data) -> Void, onChange: @escaping (Change) -> Void) {
    self.onFrame = onFrame
    let center = NotificationCenter.default
    center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { note in
      switch (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init) {
      case .began: onChange(.taken)
      case .ended:
        let options = AVAudioSession.InterruptionOptions(rawValue: note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0)
        onChange(.givenBack(resume: options.contains(.shouldResume)))
      default: break
      }
    }
    center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil) { _ in onChange(.reset) }
    center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil) { _ in onChange(.appOpened) }
  }

  func open() throws {
    guard AVAudioApplication.shared.recordPermission == .granted else { throw Failure.denied }
    try Session.take(.recording)
    do {
      try listen()
    } catch {
      close()
      throw error
    }
  }

  func close() {
    hush()
    Session.drop(.recording)
  }

  /// Stops the microphone but keeps the session: iOS tells only its owner that a call is over. No frame comes after this returns.
  func hush() {
    guard let input else { return }
    AudioQueueStop(input, true)
    frames.sync {}
    AudioQueueDispose(input, true)
    self.input = nil
  }

  private func listen() throws {
    var format = Codec.pcm
    var made: AudioQueueRef?
    try Codec.check(AudioQueueNewInputWithDispatchQueue(&made, &format, 0, frames) { [onFrame] input, buffer, _, _, _ in
      let size = Int(buffer.pointee.mAudioDataByteSize)
      if size > 0 { onFrame(Data(bytes: buffer.pointee.mAudioData, count: size)) }
      AudioQueueEnqueueBuffer(input, buffer, 0, nil)
    })
    guard let made else { throw Codec.Failure.system(kAudioQueueErr_InvalidDevice) }
    input = made
    for _ in 0..<Self.buffers {
      var buffer: AudioQueueBufferRef?
      try Codec.check(AudioQueueAllocateBuffer(made, UInt32(100 * Wav.bytesPerMs), &buffer))
      if let buffer { try Codec.check(AudioQueueEnqueueBuffer(made, buffer, 0, nil)) }
    }
    try Codec.check(AudioQueueStart(made, nil))
  }
}
