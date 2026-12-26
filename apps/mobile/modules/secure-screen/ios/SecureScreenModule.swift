import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

/// iOS cannot refuse a screenshot (spec §5.7); it can tell when the screen is mirrored or recorded, and the app hides content then.
public class SecureScreenModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SecureScreen")

    Events("onCapturedChange")

    OnStartObserving {
      NotificationCenter.default.addObserver(self, selector: #selector(self.capturedChanged), name: UIScreen.capturedDidChangeNotification, object: nil)
    }

    OnStopObserving {
      NotificationCenter.default.removeObserver(self, name: UIScreen.capturedDidChangeNotification, object: nil)
    }

    Function("isCaptured") { () -> Bool in
      UIScreen.main.isCaptured
    }

    Function("isSecure") { () -> Bool in false }

    AsyncFunction("setSecure") { (_: Bool) in }

    /// The app switcher shows the app's own cover here, not a system flag.
    Function("hidesInRecents") { () -> Bool in false }

    AsyncFunction("setHiddenInRecents") { (_: Bool) in }

    /// `localOnly` keeps the copy off the Universal Clipboard, which would carry it to the owner's other devices.
    AsyncFunction("copyPrivately") { (text: String) in
      UIPasteboard.general.setItems([[UTType.utf8PlainText.identifier: text]], options: [.localOnly: true])
    }
  }

  @objc private func capturedChanged() {
    sendEvent("onCapturedChange", ["captured": UIScreen.main.isCaptured])
  }
}
