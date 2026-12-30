import ExpoModulesCore
import Foundation

public class ShareInboxModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ShareInbox")

    OnCreate {
      // A shared recording waits here until it is taken in, and a backup made meanwhile would carry it off the phone.
      if var folder = Self.inbox()?.folder {
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? folder.setResourceValues(values)
      }
      // What a day has passed over was never taken in: the app was closed in the middle, or never opened.
      DispatchQueue.global(qos: .utility).async { try? Self.inbox()?.clear(before: Date(timeIntervalSinceNow: -86_400)) }
    }

    AsyncFunction("release") { (uri: String) -> Void in
      try Self.inbox()?.release(uri)
    }

    AsyncFunction("clear") { () -> Void in
      if let group = Self.group { UserDefaults(suiteName: group)?.removePersistentDomain(forName: group) }
      try Self.inbox()?.clear()
    }
  }

  /// Written into Info.plist with the share extension; a build without the extension has none.
  private static var group: String? { Bundle.main.object(forInfoDictionaryKey: "AppGroupIdentifier") as? String }

  private static func inbox() -> ShareInbox? {
    group.flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }.map(ShareInbox.init)
  }
}
