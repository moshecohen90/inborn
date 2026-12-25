import AVFoundation

/// The system's own codecs, both ways: a finished recording to a small .m4a, and any audio or video file to speech-model input.
enum Codec {
  enum Failure: Error { case noAudio, cancelled, system(OSStatus) }

  private static let bitrate: UInt32 = 48_000
  private static let work = DispatchQueue(label: "com.inbornapp.recorder.codec", qos: .userInitiated, attributes: .concurrent)

  static var pcm: AudioStreamBasicDescription {
    AudioStreamBasicDescription(
      mSampleRate: Double(Wav.rate), mFormatID: kAudioFormatLinearPCM, mFormatFlags: kLinearPCMFormatFlagIsSignedInteger | kLinearPCMFormatFlagIsPacked,
      mBytesPerPacket: 2, mFramesPerPacket: 1, mBytesPerFrame: 2, mChannelsPerFrame: 1, mBitsPerChannel: 16, mReserved: 0)
  }

  static func check(_ status: OSStatus) throws {
    if status != noErr { throw Failure.system(status) }
  }

  static func toM4a(_ wav: URL, _ target: URL) async throws {
    try await onWork {
      let part = URL(fileURLWithPath: target.path + ".part")
      do {
        try encode(wav, part)
        // rename(2) replaces an older file in one step; FileManager.moveItem refuses to.
        guard rename(part.path, target.path) == 0 else { throw Failure.system(errno) }
      } catch {
        try? FileManager.default.removeItem(at: part)
        throw error
      }
    }
  }

  private static func encode(_ wav: URL, _ part: URL) throws {
    var aac = AudioStreamBasicDescription(
      mSampleRate: Double(Wav.rate), mFormatID: kAudioFormatMPEG4AAC, mFormatFlags: 0,
      mBytesPerPacket: 0, mFramesPerPacket: 1024, mBytesPerFrame: 0, mChannelsPerFrame: 1, mBitsPerChannel: 0, mReserved: 0)
    var made: ExtAudioFileRef?
    try check(ExtAudioFileCreateWithURL(part as CFURL, kAudioFileM4AType, &aac, nil, AudioFileFlags.eraseFile.rawValue, &made))
    guard let file = made else { throw Failure.system(kAudioFileUnspecifiedError) }
    do {
      try setUp(file)
      let total = Wav.durationMs(wav)
      for from in stride(from: 0, to: total, by: 1_000) {
        var samples = try Wav.read(wav, from, from + 1_000)
        let count = UInt32(samples.count)
        try samples.withUnsafeMutableBytes { bytes in
          var list = AudioBufferList(mNumberBuffers: 1, mBuffers: AudioBuffer(mNumberChannels: 1, mDataByteSize: count * 2, mData: bytes.baseAddress))
          try check(ExtAudioFileWrite(file, count, &list))
        }
      }
    } catch {
      ExtAudioFileDispose(file)
      throw error
    }
    try check(ExtAudioFileDispose(file))
  }

  private static func setUp(_ file: ExtAudioFileRef) throws {
    var client = pcm
    try check(ExtAudioFileSetProperty(file, kExtAudioFileProperty_ClientDataFormat, UInt32(MemoryLayout.size(ofValue: client)), &client))
    var converter: AudioConverterRef?
    var size = UInt32(MemoryLayout<AudioConverterRef?>.size)
    try check(ExtAudioFileGetProperty(file, kExtAudioFileProperty_AudioConverter, &size, &converter))
    guard let converter else { throw Failure.system(kAudioFileUnspecifiedError) }
    var rate = bitrate
    try check(AudioConverterSetProperty(converter, kAudioConverterEncodeBitRate, 4, &rate))
    var changed: UnsafeRawPointer?
    try check(ExtAudioFileSetProperty(file, kExtAudioFileProperty_ConverterConfig, UInt32(MemoryLayout<UnsafeRawPointer?>.size), &changed))
  }

  static func toWav(_ source: URL, _ target: URL, cancelled: @escaping () -> Bool, progress: @escaping (Double) -> Void) async throws {
    let asset = AVURLAsset(url: source)
    guard let track = try await asset.loadTracks(withMediaType: .audio).first else { throw Failure.noAudio }
    let length = try await asset.load(.duration).seconds
    try await onWork {
      do {
        try decode(asset, track, length, target, cancelled, progress)
        try Wav.seal(target)
      } catch {
        try? FileManager.default.removeItem(at: target)
        throw error
      }
    }
  }

  private static func decode(
    _ asset: AVAsset, _ track: AVAssetTrack, _ length: Double, _ target: URL, _ cancelled: () -> Bool, _ progress: (Double) -> Void
  ) throws {
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
      AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: Wav.rate, AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
    ])
    output.alwaysCopiesSampleData = false
    reader.add(output)
    let out = try Wav.create(target)
    defer { try? out.close() }
    guard reader.startReading() else { throw reader.error ?? Failure.system(kAudioFileUnspecifiedError) }
    defer { reader.cancelReading() }
    var reported = 0.0
    var more = true
    while more {
      if cancelled() { throw Failure.cancelled }
      more = try autoreleasepool {
        guard let buffer = output.copyNextSampleBuffer() else { return false }
        if let bytes = try buffer.dataBuffer?.dataBytes() { try out.write(contentsOf: bytes) }
        let at = buffer.presentationTimeStamp.seconds
        if length > 0, at - reported > 2 {
          reported = at
          progress(min(max(at / length, 0), 1))
        }
        return true
      }
    }
    if reader.status != .completed { throw reader.error ?? Failure.system(kAudioFileUnspecifiedError) }
  }

  /// Decoding blocks for minutes, which the threads behind `async` must not.
  private static func onWork(_ run: @escaping () throws -> Void) async throws {
    try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
      work.async { done.resume(with: Result(catching: run)) }
    }
  }
}
