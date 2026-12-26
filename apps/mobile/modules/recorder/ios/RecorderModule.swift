import ExpoModulesCore
import os

/// Recording that outlives the screen, the files it makes, and their playback (docs in index.ts).
public class RecorderModule: Module {
  private let files = DispatchQueue(label: "com.inbornapp.recorder.files", qos: .userInitiated, attributes: .concurrent)
  private let working = Hold("inborn.writing")
  private let imports = OSAllocatedUnfairLock(initialState: 0)
  private let decodes = OSAllocatedUnfairLock(initialState: 0)
  private lazy var player = Player { [weak self] at, of, playing in
    self?.sendEvent("onPlayer", ["positionMs": at, "durationMs": of, "playing": playing])
  }

  public func definition() -> ModuleDefinition {
    Name("Recorder")

    Events("onLevel", "onState", "onPlayer", "onImport", "onStopWork")

    OnCreate { listen() }

    OnDestroy {
      onPlayer { $0.close() }
      working.drop()
    }

    Function("state") { () -> [String: Any] in Self.state() }

    /// The words are for Android's notification; iOS shows a recording mark of its own.
    AsyncFunction("start") { (path: String, _: [String: String]) in
      do {
        try Recorder.shared.start(try Self.madeRoom(path))
      } catch Recorder.Failure.busy {
        throw Self.coded("ERR_BUSY", "already recording")
      } catch Recorder.Failure.space {
        throw Self.coded("ERR_SPACE", "space")
      } catch {
        throw Self.coded("ERR_MICROPHONE", "\(error)")
      }
    }.runOnQueue(Recorder.shared.queue)

    Function("pause") { Recorder.shared.pause() }
    Function("resume") { Recorder.shared.resume() }

    AsyncFunction("stop") { (promise: Promise) in
      Recorder.shared.stop { promise.resolve(Self.state()) }
    }.runOnQueue(Recorder.shared.queue)

    /// iOS has no service for the writing-out: this is the half minute after the app leaves the screen.
    AsyncFunction("setWorking") { (on: Bool, _: [String: String]?) -> Bool in
      if on { return working.take() }
      working.drop()
      return true
    }.runOnQueue(files)

    /// After a crash: the header says how long the file was meant to be, the disk says how long it is.
    AsyncFunction("repair") { (path: String) -> Int in
      let file = Self.fileOf(path)
      if try Wav.dataBytes(file) > 0 { try Wav.seal(file) }
      return try Wav.durationMs(file)
    }.runOnQueue(files)

    AsyncFunction("slice") { (path: String, fromMs: Double, minMs: Double, maxMs: Double, last: Bool, out: String) -> [String: Any]? in
      try Slicer.cut(Self.fileOf(path), fromMs: Int(fromMs), minMs: Int(minMs), maxMs: Int(maxMs), last: last, out: Self.fileOf(out))
        .map { ["endMs": $0.endMs, "peakDb": $0.peakDb] }
    }.runOnQueue(files)

    AsyncFunction("peaks") { (path: String, count: Int) -> [Double] in
      try Slicer.peaks(Self.fileOf(path), count)
    }.runOnQueue(files)

    AsyncFunction("compress") { (wav: String, m4a: String) async throws in
      try await Codec.toM4a(Self.fileOf(wav), Self.fileOf(m4a))
    }

    AsyncFunction("importMedia") { (uri: String, wav: String) async throws -> Int in
      try await Self.toWav(self.imports, uri, wav) { self.sendEvent("onImport", ["share": $0]) }
    }

    Function("cancelImport") { () -> Void in _ = Self.next(imports) }

    AsyncFunction("decode") { (path: String, wav: String) async throws -> Int in try await Self.toWav(self.decodes, path, wav) { _ in } }

    Function("cancelDecode") { () -> Void in _ = Self.next(decodes) }

    Function("play") { (path: String, fromMs: Double?) in onPlayer { try $0.play(Self.fileOf(path), fromMs.map { Int($0) }) } }
    Function("pausePlayer") { onPlayer { $0.pause() } }
    Function("seek") { (ms: Double) in onPlayer { $0.seek(Int(ms)) } }
    Function("setSpeed") { (rate: Double) in onPlayer { $0.speed(Float(rate)) } }
    Function("closePlayer") { onPlayer { $0.close() } }
  }

  private func listen() {
    Recorder.shared.listen(
      onLevel: { [weak self] db, durationMs in self?.sendEvent("onLevel", ["db": db, "durationMs": durationMs]) },
      onState: { [weak self] in self?.sendEvent("onState", Self.state()) })
  }

  private func onPlayer(_ run: @escaping (Player) throws -> Void) {
    let player = self.player
    player.queue.async { [weak self] in
      do {
        try run(player)
      } catch {
        player.close()
        self?.sendEvent("onPlayer", ["positionMs": 0, "durationMs": 0, "playing": false, "error": "\(error)"])
      }
    }
  }

  private static func next(_ runs: OSAllocatedUnfairLock<Int>) -> Int {
    runs.withLock {
      $0 += 1
      return $0
    }
  }

  private static func toWav(_ runs: OSAllocatedUnfairLock<Int>, _ source: String, _ wav: String, _ progress: @escaping (Double) -> Void) async throws -> Int {
    let run = next(runs)
    do {
      let target = try madeRoom(wav)
      try await Codec.toWav(fileOf(source), target, cancelled: { runs.withLock { $0 } != run }, progress: progress)
      return try Wav.durationMs(target)
    } catch Codec.Failure.noAudio {
      throw coded("ERR_NO_AUDIO", "no-audio")
    } catch Codec.Failure.cancelled {
      throw coded("ERR_CANCELLED", "cancelled")
    } catch Codec.Failure.space {
      throw coded("ERR_SPACE", "space")
    } catch {
      throw coded("ERR_IMPORT", "\(error)")
    }
  }

  private static func state() -> [String: Any] {
    let now = Recorder.shared.snapshot
    return [
      "state": now.phase.rawValue, "path": now.file?.path as Any? ?? NSNull(), "durationMs": now.durationMs, "silenced": now.silenced,
      "silencedMs": now.silencedMs, "endedBy": now.endedBy as Any? ?? NSNull(),
    ]
  }

  private static func madeRoom(_ path: String) throws -> URL {
    let file = fileOf(path)
    try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    return file
  }

  private static func fileOf(_ path: String) -> URL {
    if path.hasPrefix("file:"), let url = URL(string: path) { return url }
    return URL(fileURLWithPath: path)
  }

  private static func coded(_ code: String, _ description: String) -> Exception {
    Exception(name: "Recorder", description: description, code: code)
  }
}
