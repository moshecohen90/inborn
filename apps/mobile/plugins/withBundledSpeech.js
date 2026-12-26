const fs = require("fs");
const path = require("path");
const { IOSConfig, withDangerousMod, withXcodeProject } = require("expo/config-plugins");
const files = require("../speech-files.json");

/**
 * The files that turn speech into text ship inside the app itself, so the first recording works before anything is
 * delivered: `assets/<file>` on Android, the bundle root on iOS. Copied from INBORN_MODELS_DIR (default
 * `<repo>/.models`, filled by scripts/fetch-shipped-files.mjs) at prebuild, never committed. The example dictations
 * beside them are in the repo (assets/examples).
 */
function withBundledSpeech(config) {
  config = withDangerousMod(config, [
    "android",
    (config) => {
      copyAll(config.modRequest, path.join(config.modRequest.platformProjectRoot, "app", "src", "main", "assets"));
      return config;
    },
  ]);
  return withXcodeProject(config, (config) => {
    const { platformProjectRoot, projectName } = config.modRequest;
    for (const file of copyAll(config.modRequest, path.join(platformProjectRoot, projectName, "Models"))) {
      const filepath = path.join(projectName, "Models", file);
      if (!config.modResults.hasFile(filepath)) {
        IOSConfig.XcodeUtils.addResourceFileToGroup({ filepath, groupName: projectName, project: config.modResults, isBuildFile: true, verbose: true });
      }
    }
    return config;
  });
}

function copyAll({ projectRoot }, destDir) {
  const from = process.env.INBORN_MODELS_DIR || path.join(projectRoot, "..", "..", ".models");
  const copied = [];
  for (const { file, bytes } of files) {
    const source = path.join(from, file);
    const dest = path.join(destDir, file);
    if (!fs.existsSync(source) || fs.statSync(source).size !== bytes) {
      console.warn(`withBundledSpeech: skipping ${file} (missing or wrong size at ${source}; run node scripts/fetch-shipped-files.mjs)`);
      fs.rmSync(dest, { force: true });
      continue;
    }
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(source, dest);
    copied.push(file);
  }
  const examples = path.join(projectRoot, "assets", "examples");
  for (const file of fs.readdirSync(examples)) {
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(path.join(examples, file), path.join(destDir, file));
    copied.push(file);
  }
  return copied;
}

module.exports = withBundledSpeech;
