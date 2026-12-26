const { withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

const DOMAINS = ["root", "file", "database", "sharedpref", "external", "device_root", "device_file", "device_database", "device_sharedpref"];
const nothing = DOMAINS.map((domain) => `    <exclude domain="${domain}" path="." />`).join("\n");

const RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
${nothing}
  </cloud-backup>
  <device-transfer>
${nothing}
  </device-transfer>
</data-extraction-rules>
`;

/** From Android 12 on, `allowBackup: false` stops the cloud backup only: a phone-to-phone transfer still copies whatever these rules do not refuse. */
function withNoBackup(config) {
  config = withAndroidManifest(config, (config) => {
    config.modResults.manifest.application[0].$["android:dataExtractionRules"] = "@xml/nothing_leaves";
    return config;
  });
  return withDangerousMod(config, [
    "android",
    (config) => {
      const dir = path.join(config.modRequest.platformProjectRoot, "app", "src", "main", "res", "xml");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "nothing_leaves.xml"), RULES);
      return config;
    },
  ]);
}

module.exports = withNoBackup;
module.exports.RULES = RULES;
