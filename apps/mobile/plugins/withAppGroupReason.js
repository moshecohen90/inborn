const { readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const { withFinalizedMod } = require("expo/config-plugins");

const OWN_DEFAULTS = "<string>CA92.1</string>";
const APP_GROUP_DEFAULTS = "<string>1C8F.1</string>";

/** The privacy manifest with the reason for UserDefaults that are shared through an App Group. */
function withReason(manifest) {
  if (manifest.includes(APP_GROUP_DEFAULTS)) return manifest;
  if (!manifest.includes(OWN_DEFAULTS)) throw new Error("withAppGroupReason: the share extension's privacy manifest no longer declares UserDefaults the way this plugin knows");
  return manifest.replace(OWN_DEFAULTS, OWN_DEFAULTS + APP_GROUP_DEFAULTS);
}

/**
 * expo-share-intent hands the item over in the App Group's UserDefaults and declares only the reason for an app's own.
 * The app's manifest gets the second reason from `ios.privacyManifests`; the extension has a manifest of its own, written late, so this runs last.
 * @param {import("expo/config").ExpoConfig} config
 * @param {{ extension: string }} options the extension's `iosShareExtensionName`
 */
function withAppGroupReason(config, { extension }) {
  return withFinalizedMod(config, [
    "ios",
    (c) => {
      const file = path.join(c.modRequest.platformProjectRoot, extension.replace(/[^a-zA-Z0-9]/g, ""), "PrivacyInfo.xcprivacy");
      writeFileSync(file, withReason(readFileSync(file, "utf8")));
      return c;
    },
  ]);
}

module.exports = withAppGroupReason;
module.exports.withReason = withReason;
