import { readFileSync } from "node:fs";
import path from "node:path";
import type { ConfigContext, ExpoConfig } from "expo/config";
import PICK_TYPES from "./src/documents/pickTypes.json";
import ANDROID_WRITERS from "../../packages/core/src/catalog/androidWriters.json";
import { writeBuildInfo } from "./scripts/build-info.cjs";

/* Release Android builds must not declare INTERNET (spec §5.1, D3). Metro needs it in development only. */
const dev = process.env.APP_VARIANT === "development";

/* QA F265/F279: the dev/QA variant is its own app on both stores, so installing it can never replace the store build
   on a real phone and wipe that build's container (F144 cost Moshe his chats). Android was left sharing one package
   until F279, where the only thing that stopped a debug build landing on top of the real one was Play's versionCode
   downgrade check. Sideloaded QA builds get no Play asset packs under either id, so nothing is lost by splitting. */
const STORE_ID = "com.inbornapp.mobile";
const QA_ID = "com.inbornapp.mobile.qa";
const IOS_BUNDLE_ID = dev ? QA_ID : STORE_ID;
const ANDROID_PACKAGE = dev ? QA_ID : STORE_ID;

/**
 * The store-bundle gate (QA F257, security review S5). Metro inlines every `EXPO_PUBLIC_*` at bundle time, so one
 * left over in the building shell ships inside a store bundle — `EXPO_PUBLIC_ALLOW_TEST_PURCHASES` would make it
 * accept Apple sandbox and `android.test.*` transactions. `scripts/check-store-env.sh` has said so since round 9 and
 * nothing ever called it; this file is the one every build path evaluates (prebuild, export, gradle, Xcode), and it
 * reads that script's own list so there is one list and two gates.
 */
const DEV_SWITCHES = readFileSync(path.join(__dirname, "../../scripts/dev-switches.txt"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));
if (!dev) {
  const leaked = DEV_SWITCHES.filter((v) => process.env[v]);
  if (leaked.length) throw new Error(`store build refused: dev switch set in the environment: ${leaked.join(", ")} — unset it or build with APP_VARIANT=development (scripts/check-store-env.sh)`);
}

/* Share target (spec §7.7): text, and everything that can become an item (a voice message, a film, a photo, a document), arrive through ACTION_SEND; "Ask Inborn" (PROCESS_TEXT) lives in modules/share-target. No permission is involved. */
const shareIntentFilters = [
  { action: "SEND", category: ["DEFAULT"], data: [{ mimeType: "text/plain" }] },
  { action: "SEND", category: ["DEFAULT"], data: ["audio/*", "application/ogg", "video/*", "image/*", ...PICK_TYPES].map((mimeType) => ({ mimeType })) },
];
/* iOS share sheet (S43): expo-share-intent's extension hands the item to the app through the App Group. INBORN_IOS_SHARE_EXT=0 skips the
   extension target for builds signed with the wildcard development profile only (the App ID needs the App Groups capability). */
const iosShareExtension = process.env.INBORN_IOS_SHARE_EXT !== "0";
const SHARE_EXTENSION = "Ask Inborn";
/* Usage strings for the microphone, speech recognition, camera, Face ID and photos (spec §11); one file per UI language, English in Info.plist itself. */
/* Under an "ios" key so Expo never copies them into Android string resources (lintVital rejects untranslated extras). */
const USAGE = (JSON.parse(readFileSync(path.join(__dirname, "locales/en.json"), "utf8")) as { ios: Record<string, string> }).ios;
const LOCALES = Object.fromEntries(["de", "es", "fr", "ja", "pt-BR", "ko", "zh-Hant"].map((l) => [l, `./locales/${l}.json`]));

/* The proof screen shows the commit the build came from so a reader can match it against the published hash (S50).
   Written before Metro starts, on every expo command: export, prebuild and the native bundle phase (F452). */
writeBuildInfo();

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: dev ? "Inborn (dev)" : "Inborn",
  slug: "inborn",
  scheme: "inborn",
  version: "2.0.0",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  /* All icon files come from design/icon/build.mjs (spec §9.8); edit the SVG master there, never these PNGs. */
  icon: "./assets/icon.png",
  ios: {
    bundleIdentifier: IOS_BUNDLE_ID,
    buildNumber: "48",
    supportsTablet: true,
    /* The floor §6.3, the release checklist and the privacy policy all declare; Expo's Podfile template would leave 16.4. */
    deploymentTarget: "17.0",
    /* Icon Composer bundle: Xcode 26 renders Liquid Glass + the iOS 18 light/dark/tinted fallbacks from its layers. */
    icon: "../../design/icon/Inborn.icon",
    /* The share extension hands an item over in the App Group's UserDefaults; a recording needs room on the disk; a picked file is asked for its size.
       Pod install adds the reasons of the libraries it builds. A prebuilt one (expo-file-system) brings none, and Apple refuses an upload that uses such a call undeclared. */
    privacyManifests: {
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults", NSPrivacyAccessedAPITypeReasons: ["1C8F.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace", NSPrivacyAccessedAPITypeReasons: ["E174.1"] },
        { NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp", NSPrivacyAccessedAPITypeReasons: ["3B52.1"] },
      ],
    },
    infoPlist: {
      /* Only HTTPS via the OS for the model download: exempt, so TestFlight never blocks on export compliance. */
      ITSAppUsesNonExemptEncryption: false,
      ...USAGE,
      /* A recording goes on with the phone locked. */
      UIBackgroundModes: ["audio"],
      /* A test build shows its folder in Files, so a test can put a file there and pick it the way a person does. */
      ...(dev ? { UIFileSharingEnabled: true, LSSupportsOpeningDocumentsInPlace: true } : {}),
      CFBundleLocalizations: ["en", "de", "es", "fr", "ja", "pt-BR", "ko", "zh-Hant"],
    },
  },
  locales: LOCALES,
  android: {
    package: ANDROID_PACKAGE,
    /* Play rejects a versionCode it has already seen, so each upload bumps it via INBORN_VERSION_CODE (scripts/play-upload.mjs --next-version-code prints the next free one). */
    versionCode: Number(process.env.INBORN_VERSION_CODE) || 1,
    adaptiveIcon: {
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
      backgroundColor: "#0D1115",
    },
    intentFilters: shareIntentFilters,
    /* Chats, keys and models never leave the device through Google's backup either (spec §10.6 #42). */
    allowBackup: false,
    /* The release manifest is exactly the allowlist in scripts/check-android-permissions.sh; everything a library adds beyond it is removed here (docs/legal/app-privacy-details.md §4.2). */
    blockedPermissions: dev
      ? []
      : [
          "android.permission.INTERNET",
          "android.permission.SYSTEM_ALERT_WINDOW",
          "android.permission.READ_EXTERNAL_STORAGE",
          "android.permission.WRITE_EXTERNAL_STORAGE",
          /* expo-network: only ConnectivityManager is read (proof screen S03); Wi-Fi details are Play's business. */
          "android.permission.ACCESS_WIFI_STATE",
          /* androidx.work (Play asset-delivery transitive): extraction runs through JobScheduler on API 26+, no boot receiver. */
          "android.permission.RECEIVE_BOOT_COMPLETED",
          /* installreferrer (Play Billing transitive): attribution is telemetry. */
          "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
          /* Pre-API 28 alias of USE_BIOMETRIC. */
          "android.permission.USE_FINGERPRINT",
        ],
  },
  web: { bundler: "metro", output: "single", favicon: "./assets/favicon.png" },
  /* `devVariant` is decided here, at config time, and baked into the bundle: a store build cannot be given it by an
     environment variable later, and an APP_VARIANT that flips it also declares INTERNET, which the Android permission
     gate refuses. It is what lets the licence verifier accept sandbox proofs in a QA build and never in a store one. */
  extra: { devVariant: dev },
  plugins: [
    ["expo-router", { root: "./src/app" }],
    "llama.rn",
    ...(iosShareExtension
      ? [
          [
            "expo-share-intent",
            {
              disableAndroid: true,
              iosShareExtensionName: SHARE_EXTENSION,
              iosActivationRules: { NSExtensionActivationSupportsText: true, NSExtensionActivationSupportsWebURLWithMaxCount: 1, NSExtensionActivationSupportsFileWithMaxCount: 1, NSExtensionActivationSupportsImageWithMaxCount: 1, NSExtensionActivationSupportsMovieWithMaxCount: 1 },
            },
          ] as [string, Record<string, unknown>],
          ["./plugins/withAppGroupReason", { extension: SHARE_EXTENSION }] as [string, Record<string, unknown>],
        ]
      : []),
    /* StoreKit 2 + Play Billing (spec §12.4). Purchases are verified in @inborn/core; the plugin only links the native billing SDKs. */
    "expo-iap",
    /* Dev builds only: puts storekit/Inborn.storekit into the Xcode project + a UI test target that drives StoreKit Testing (ios-tests/). */
    "./plugins/withStoreKitTesting",
    "expo-localization",
    ["expo-local-authentication", { faceIDPermission: USAGE.NSFaceIDUsageDescription }],
    /* Dictation (spec §7.4): RECORD_AUDIO + the on-device recogniser's package visibility; the flag that forbids the network is set at start(). */
    ["expo-speech-recognition", { microphonePermission: USAGE.NSMicrophoneUsageDescription, speechRecognitionPermission: USAGE.NSSpeechRecognitionUsageDescription, androidSpeechServicePackages: ["com.google.android.as", "com.google.android.tts"] }],
    /* Image input (spec §7.1): photos are downscaled + EXIF-stripped on the device. (`microphonePermission: false` would strip RECORD_AUDIO from the whole app.) */
    ["expo-image-picker", { photosPermission: USAGE.NSPhotoLibraryUsageDescription, cameraPermission: USAGE.NSCameraUsageDescription }],
    ["expo-sqlite", { useSQLCipher: true }],
    /* The small speech model and the pause detector ship inside the app on both platforms (speech-files.json): a first recording is written down with nothing to download. */
    "./plugins/withBundledSpeech",
    /* Pack sources come from INBORN_MODELS_DIR at prebuild (plugins/withAssetPacks.js); models are never committed. Asset names must equal the catalog `file` names: the vault looks the delivered pack up by them. */
    ["./plugins/withAssetPacks", { packs: selectedPacks() }],
    /* Release signing with the Play upload key when INBORN_UPLOAD_KEYSTORE is set at build time; debug keystore otherwise. */
    "./plugins/withUploadSigning",
    /* R8, resource shrinking and the native builds no phone loads (plugins/withReleaseSize.js). */
    "./plugins/withReleaseSize",
    "./plugins/withoutBillingLog",
    "./plugins/withNoBackup",
    /* Spec floor is Android 8.0 (docs/qa/release-checklist.md T30). */
    ["./plugins/withMinSdk", { minSdkVersion: 26 }],
    /* The stored theme decides the night mode before the first paint; the dark ground is the FARADAY bg token (packages/ui tokens.ts). */
    ["./plugins/withStoredNightMode", { darkBackground: "#0A0D11" }],
    /* A hardware keyboard's TAB must be able to leave a list (QA F27); React Native's own scroll-view focus search cannot. */
    "./plugins/withScrollFocusEscape",
    /* Expo pins ios.deploymentTarget on the app target only; this carries it to the project level too (§6.3, gap #18). */
    "./plugins/withProjectDeploymentTarget",
  ],
});

/* Tier keys for INBORN_PACKS="writer-e2b" (a subset for Play internal testing; unset = all a phone can be offered). Pack names and asset names must match the catalog's play-asset-pack deliveries.
   Every pack is on-demand: an install-time pack counts in the size the store shows, and a fast-follow one starts downloading before the user chose anything. */
const ALL_PACKS = {
  /* The text models, by catalog id; which of them a store build carries is androidWriters.json's to say. Pieces of one file, cut by scripts/android-packs.mjs --split. */
  "writer-e4b": [
    { name: "inborn_model_writer_e4b_1", deliveryType: "on-demand", assets: { "gemma-4-E4B-it.litertlm.1of3": "gemma-4-E4B-it.litertlm.1of3" } },
    { name: "inborn_model_writer_e4b_2", deliveryType: "on-demand", assets: { "gemma-4-E4B-it.litertlm.2of3": "gemma-4-E4B-it.litertlm.2of3" } },
    { name: "inborn_model_writer_e4b_3", deliveryType: "on-demand", assets: { "gemma-4-E4B-it.litertlm.3of3": "gemma-4-E4B-it.litertlm.3of3" } },
  ],
  "writer-e2b": [
    { name: "inborn_model_writer_e2b_1", deliveryType: "on-demand", assets: { "gemma-4-E2B-it.litertlm.1of2": "gemma-4-E2B-it.litertlm.1of2" } },
    { name: "inborn_model_writer_e2b_2", deliveryType: "on-demand", assets: { "gemma-4-E2B-it.litertlm.2of2": "gemma-4-E2B-it.litertlm.2of2" } },
  ],
  writer: [{ name: "inborn_model_writer", deliveryType: "on-demand", assets: { "Ternary-Bonsai-2-4B-Q2_0.gguf": "Ternary-Bonsai-2-4B-Q2_0.gguf" } }],
  /* The two better listeners; the smallest one is inside the app (withBundledSpeech). */
  listener: [
    { name: "inborn_model_listener", deliveryType: "on-demand", assets: { "mmproj-cohere-transcribe-2.0-nano-Q8_0.gguf": "mmproj-cohere-transcribe-2.0-nano-Q8_0.gguf" } },
    { name: "inborn_model_listener_decoder", deliveryType: "on-demand", assets: { "cohere-transcribe-2.0-nano-Q8_0.gguf": "cohere-transcribe-2.0-nano-Q8_0.gguf" } },
  ],
  whisperSmall: [{ name: "inborn_model_whisper_small", deliveryType: "on-demand", assets: { "ggml-small-q5_1.bin": "ggml-small-q5_1.bin" } }],
} as const;

function selectedPacks() {
  const raw = process.env.INBORN_PACKS?.trim();
  const offered = (key: string) => !key.startsWith("writer") || ANDROID_WRITERS.some((w) => w.model === key);
  if (!raw) return Object.entries(ALL_PACKS).flatMap(([key, packs]) => (offered(key) ? [...packs] : []));
  return raw.split(",").flatMap((k: string): (typeof ALL_PACKS)[keyof typeof ALL_PACKS][number][] => {
    const packs = ALL_PACKS[k.trim() as keyof typeof ALL_PACKS];
    if (!packs) throw new Error(`INBORN_PACKS: unknown pack "${k}" (known: ${Object.keys(ALL_PACKS).join(", ")})`);
    return [...packs];
  });
}
