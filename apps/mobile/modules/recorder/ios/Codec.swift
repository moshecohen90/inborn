import AVFoundation

/// The system's own codecs, both ways: a finished recording to a small .m4a, and any audio or video file to speech-model input.
enum Codec {
  enum Failure: Error { case noAudio, cancelled, space, system(OSStatus) }

  private static let bitrate: UInt32 = 48_000
  private static let spaceCheckBytes = 4 * 1024 * 1024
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
      let total = try Wav.durationMs(wav)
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

  /// Throws `space` before the phone is so full that a recording beside it would end.
  static func toWav(_ source: URL, _ target: URL, cancelled: @escaping () -> Bool, progress: @escaping (Double) -> Void) async throws {
    let asset = AVURLAsset(url: source)
    let tracks = try await voices(asset)
    if tracks.isEmpty { throw Failure.noAudio }
    let length = try await asset.load(.duration).seconds
    try await onWork {
      do {
        try decode(asset, tracks, length, target, cancelled, progress)
        try Wav.seal(target)
      } catch {
        try? FileManager.default.removeItem(at: target)
        throw error
      }
    }
  }

  /// A call or an interview may keep each speaker on a track of its own. Other languages of a film are switched off in the
  /// file, and a track with a fallback says the same as the fallback, in a format fewer can read.
  private static func voices(_ asset: AVAsset) async throws -> [AVAssetTrack] {
    let all = try await asset.loadTracks(withMediaType: .audio)
    var voices: [AVAssetTrack] = []
    for track in all {
      let (isOn, isReadable) = try await track.load(.isEnabled, .isDecodable)
      if isOn, isReadable, try await track.loadAssociatedTracks(ofType: .audioFallback).isEmpty { voices.append(track) }
    }
    return voices.isEmpty ? Array(all.prefix(1)) : voices
  }

  private static func decode(
    _ asset: AVAsset, _ tracks: [AVAssetTrack], _ length: Double, _ target: URL, _ cancelled: () -> Bool, _ progress: (Double) -> Void
  ) throws {
    let reader = try AVAssetReader(asset: asset)
    let settings: [String: Any] = [
      AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: Wav.rate, AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
    ]
    let output = tracks.count == 1
      ? AVAssetReaderTrackOutput(track: tracks[0], outputSettings: settings) : AVAssetReaderAudioMixOutput(audioTracks: tracks, audioSettings: settings)
    output.alwaysCopiesSampleData = false
    reader.add(output)
    let out = try Wav.create(target)
    defer { try? out.close() }
    guard reader.startReading() else { throw reader.error ?? Failure.system(kAudioFileUnspecifiedError) }
    defer { reader.cancelReading() }
    var stereo = Stereo(rate: Wav.rate)
    var unchecked = spaceCheckBytes
    var reported = 0.0
    var more = true
    while more {
      if cancelled() { throw Failure.cancelled }
      more = try autoreleasepool {
        guard let buffer = output.copyNextSampleBuffer() else { return false }
        if let bytes = try buffer.dataBuffer?.dataBytes(), let format = buffer.formatDescription {
          let mono = mix(bytes, weights(format), &stereo)
          unchecked += mono.count
          if unchecked >= spaceCheckBytes {
            unchecked = 0
            if Recorder.freeBytes(target) < Recorder.startFreeBytes { throw Failure.space }
          }
          try out.write(contentsOf: mono)
        }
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

  private static func mix(_ bytes: Data, _ usual: [Float], _ stereo: inout Stereo) -> Data {
    let all = [Int16](unsafeUninitializedCapacity: bytes.count / 2) { buffer, count in count = bytes.copyBytes(to: buffer) / 2 }
    let weights = usual.count == 2 ? stereo.weights(all) : usual
    let channels = weights.count
    let mono = (0..<all.count / channels).map { i -> Int16 in
      var sum: Float = 0
      for c in 0..<channels { sum += Float(all[i * channels + c]) * weights[c] }
      return Int16(min(max(sum.rounded(), -32_768), 32_767))
    }
    return mono.withUnsafeBytes { Data($0) }
  }

  /// The system's own downmix lets loud stereo clip and keeps only the first of several tracks without a layout. Weights as in Codec.kt.
  private static func weights(_ format: CMFormatDescription) -> [Float] {
    let channels = max(Int(format.audioStreamBasicDescription?.mChannelsPerFrame ?? 1), 1)
    let places = channels > 2 ? places(format) : []
    guard places.count == channels, places.contains(kAudioChannelLabel_Left) else { return Array(repeating: 1 / Float(channels), count: channels) }
    return places.map {
      switch $0 {
      case _ where channels == 4, kAudioChannelLabel_Left, kAudioChannelLabel_Right: return 0.707
      case kAudioChannelLabel_Center: return 1
      case kAudioChannelLabel_LFEScreen, kAudioChannelLabel_LFE2: return 0
      default: return 0.5
      }
    }
  }

  /// By label, not by position: an .m4a puts the centre first, a .wav third.
  private static func places(_ format: CMFormatDescription) -> [AudioChannelLabel] {
    guard let layout = format.audioChannelLayout else { return [] }
    if layout.tag == kAudioChannelLayoutTag_UseChannelDescriptions { return layout.channelDescriptions.map(\.mChannelLabel) }
    let isBitmap = layout.tag == kAudioChannelLayoutTag_UseChannelBitmap
    var key = isBitmap ? layout.bitmap.rawValue : layout.tag
    var named = ManagedAudioChannelLayout(maximumDescriptions: 64)
    var size = UInt32(named.sizeInBytes)
    let status = named.withUnsafeMutablePointer {
      AudioFormatGetProperty(isBitmap ? kAudioFormatProperty_ChannelLayoutForBitmap : kAudioFormatProperty_ChannelLayoutForTag, 4, &key, &size, $0)
    }
    return status == noErr ? named.channelDescriptions.map(\.mChannelLabel) : []
  }

  /// Decoding blocks for minutes, which the threads behind `async` must not.
  private static func onWork(_ run: @escaping () throws -> Void) async throws {
    try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
      work.async { done.resume(with: Result(catching: run)) }
    }
  }
}
