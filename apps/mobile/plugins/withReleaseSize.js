const { withAppBuildGradle, withDangerousMod, withGradleProperties } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const SHRINK = { "android.enableMinifyInReleaseBuilds": "true", "android.enableShrinkResourcesInReleaseBuilds": "true" };

/* JNI, JSI and reflection reach these by name; R8 sees no caller. */
const RULES = `
# plugins/withReleaseSize.js
-keep class com.rnllama.** { *; }
-keep class com.rnwhisper.** { *; }
-keep class com.fugood.** { *; }
-keep class com.googlecode.tesseract.android.** { *; }
-keep class com.googlecode.leptonica.android.** { *; }
-keep class com.inbornapp.** { *; }
-keep class net.zetetic.** { *; }
-keep class com.tom_roush.pdfbox.** { *; }
-keep class com.tom_roush.fontbox.** { *; }
-keep class com.google.ai.edge.litertlm.** { *; }
-dontwarn com.gemalto.jp2.**
-dontwarn org.bouncycastle.**
-dontwarn org.slf4j.**
-dontwarn com.google.android.datatransport.**
-dontwarn kotlin.reflect.full.**
-dontwarn kotlin.reflect.jvm.**
-dontwarn org.tensorflow.lite.**
`;

/*
 * The Hexagon/OpenCL build of the engine is the one that aborted on a Snapdragon 8 Gen 2 (Play Vitals, 29.10.2026); the
 * CPU build for the same cores is loaded instead. i8mm without dotprod is a CPU no phone has, and the generic pair is
 * never reached (patches/llama.rn). bouncycastle's pqc tables serve post-quantum signatures, which no PDF uses.
 */
const ENGINES = ["_v8_2_dotprod_i8mm_hexagon_opencl", "_v8_2_i8mm", ""];
const EXCLUDE = {
  jniLibs: ENGINES.flatMap((v) => [`**/librnllama${v}.so`, `**/librnllama_jni${v}.so`]),
  resources: ["org/bouncycastle/pqc/**"],
};
const MARK = "// plugins/withReleaseSize.js";

/** What a phone downloads besides the model: R8 on, resources shrunk, and the native builds nobody loads left out. */
function withReleaseSize(config) {
  config = withGradleProperties(config, (config) => {
    for (const [key, value] of Object.entries(SHRINK)) {
      const i = config.modResults.findIndex((p) => p.type === "property" && p.key === key);
      const item = { type: "property", key, value };
      if (i >= 0) config.modResults[i] = item;
      else config.modResults.push(item);
    }
    return config;
  });
  config = withAppBuildGradle(config, (config) => {
    if (config.modResults.contents.includes(MARK)) return config;
    const list = (items) => items.map((s) => `"${s}"`).join(", ");
    config.modResults.contents += `
${MARK}
android.packagingOptions.jniLibs.excludes.addAll([${list(EXCLUDE.jniLibs)}])
android.packagingOptions.resources.excludes.addAll([${list(EXCLUDE.resources)}])
android.androidResources.ignoreAssetsPatterns.addAll(["!ggml-hexagon"])
`;
    return config;
  });
  return withDangerousMod(config, [
    "android",
    (config) => {
      const file = path.join(config.modRequest.platformProjectRoot, "app", "proguard-rules.pro");
      const rules = fs.readFileSync(file, "utf8");
      if (!rules.includes("plugins/withReleaseSize.js")) fs.writeFileSync(file, rules + RULES);
      return config;
    },
  ]);
}

module.exports = withReleaseSize;
module.exports.EXCLUDE = EXCLUDE;
