# Store questionnaires: exact answers and why

Spec basis: §11.1, §11.2, §11.5, §10.10 #64, #67. Verified 5 September 2026 against Apple's App Privacy Details page, Apple's age-rating announcement, Google Play's Data safety help, the AI-Generated Content policy pages and the July 2026 Play policy announcement (sources at the end). Revised 26 December 2026 for the recording and dictation version. Everything below is entered into App Store Connect / Play Console as a **draft**; submission is Moshe's action.

## 1. Apple App Privacy (App Store Connect › App Privacy)

**Answer: "Data Not Collected."** Concretely: to "Do you or your third-party partners collect data from this app?" answer **No**. No data types, no purposes, no tracking.

Why this is honest, per Apple's definitions:
- Apple defines *collect* as "transmitting data off the device in a way that allows you and/or your third-party partners to access it for a period longer than what is necessary to service the transmitted request in real time." The app transmits nothing except the HTTPS request for a model file the user tapped Install on — on iOS, iPadOS, Windows, macOS and the web tier, on every version we support, from `models.inbornapp.com` (Android has no `INTERNET` permission at all and gets its models through Play). We do not use Apple-hosted Background Assets, so that host does appear in the App Privacy Report while the download runs. Apple's page says explicitly that an IP address "sent on a server call and not retained" need not be disclosed. We keep no request logs (Cloudflare R2, no logpush).
- "Data that is processed only on device is not 'collected'." Recordings, transcripts, papers, notes, questions and reports: all on device.
- Purchases: "You are not responsible for disclosing data collected by Apple." StoreKit transactions are Apple's.
- Crash and usage diagnostics: only via the OS opt-in, collected by Apple. Not ours.
- Support email: happens outside the app in the user's mail client; even inside Apple's optional-disclosure test (infrequent, optional, user-provided with consent, not primary functionality) it would be exempt.
- Third-party SDKs: none with network access, so nothing to declare on their behalf. Keep it that way: any SDK addition re-opens this section (spec §10.9 #60).

Also in App Store Connect: **Privacy Policy URL** = `https://inbornapp.com/privacy` (required by Guideline 5.1.1 even with zero collection); **App Review notes** (see §6). Every URL the two store forms ask for is listed in §1a.

## 1a. The URLs both stores ask for

One canonical set, entered identically in App Store Connect and Play Console. They live in `docs/store/listing.*.json`
under `urls`, `docs/store/scripts/check-store-copy.mjs` fails when a locale drifts from them, the app opens the same
paths (`apps/mobile/src/lib/legalLinks.ts`) and `apps/site/build.mjs` publishes them.

| Field | URL | Where it is required |
|---|---|---|
| Marketing / app website | `https://inbornapp.com/` | Optional in both stores |
| **Privacy policy** | `https://inbornapp.com/privacy` | Apple Guideline 5.1.1; Play requires it for every app |
| Terms of use / EULA | `https://inbornapp.com/terms` | Apple "Licence Agreement" (custom EULA); Play listing |
| **Accessibility statement** | `https://inbornapp.com/accessibility` | Not a store field. It is what the Israeli Service Accessibility Regulations and the European Accessibility Act expect to find published, and support links to it |
| Support | `https://inbornapp.com/support` | Apple Support URL (required); Play support website |

The accessibility statement (`docs/legal/accessibility-policy.md`) is a public partial-conformance statement: it names
WCAG 2.2 AA as the bar and lists the gaps we have measured. On desktop and in a browser, Enter sends a message from a
hardware keyboard and Shift+Enter breaks the line (accessibility statement §3). One gap changes store answers if either
store asks about accessibility features: the delete/wipe button's text is below 4.5:1 in the dark theme. Do not claim a feature the statement lists as a gap.

## 2. PrivacyInfo.xcprivacy (app-level privacy manifest)

Apple requires the app's own manifest to declare every "required reason API" the app *and its non-manifest dependencies* touch. Inventory of manifests actually present in `node_modules` (worktree, 5.9.2026):

| Dependency manifest | Declares |
|---|---|
| react-native/React/Resources | FileTimestamp C617.1, UserDefaults CA92.1 |
| react-native/ReactCommon/cxxreact | FileTimestamp C617.1 |
| react-native/ReactCommon/react/timing | SystemBootTime 35F9.1 |
| react-native third-party (boost, glog, RCT-Folly) | present, no APIs |
| expo-file-system | FileTimestamp 0A2A.1, 3B52.1; DiskSpace E174.1, 85F4.1 |
| expo-constants, expo-localization | UserDefaults CA92.1 |
| expo-share-intent (the share extension's own manifest) | UserDefaults CA92.1; our plugin adds 1C8F.1 |
| llama.rn 0.12.9 | **no manifest** (C++ engine; uses `stat`/`mmap` on model files) |
| expo-sqlite, expo-secure-store, expo-local-authentication, expo-crypto | no manifest in the pod (Swift modules; expo-sqlite writes files, which is not a required-reason API by itself) |

Because llama.rn ships no manifest and reads file metadata, the app-level manifest must cover the file-timestamp category itself. Content to put in `apps/mobile` via `app.config.ts` → `ios.privacyManifests` (Expo writes the file at prebuild):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>NSPrivacyTracking</key><false/>
  <key>NSPrivacyTrackingDomains</key><array/>
  <key>NSPrivacyCollectedDataTypes</key><array/>
  <key>NSPrivacyAccessedAPITypes</key>
  <array>
    <dict>
      <key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategoryFileTimestamp</string>
      <key>NSPrivacyAccessedAPITypeReasons</key>
      <array><string>C617.1</string><string>3B52.1</string></array>
    </dict>
    <dict>
      <key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategoryUserDefaults</string>
      <key>NSPrivacyAccessedAPITypeReasons</key>
      <array><string>CA92.1</string><string>1C8F.1</string></array>
    </dict>
    <dict>
      <key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategorySystemBootTime</string>
      <key>NSPrivacyAccessedAPITypeReasons</key>
      <array><string>35F9.1</string></array>
    </dict>
    <dict>
      <key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategoryDiskSpace</string>
      <key>NSPrivacyAccessedAPITypeReasons</key>
      <array><string>E174.1</string><string>85F4.1</string></array>
    </dict>
  </array>
</dict>
</plist>
```

Reason codes and why each is true for Inborn:
- **C617.1** file timestamps inside the app container (model files, DB, exports). **3B52.1** timestamps of files the user picked via the document picker.
- **CA92.1** UserDefaults for the app's own settings.
- **1C8F.1** UserDefaults shared by the app and its own share extension through their App Group: the extension ("Ask Inborn" in the share sheet) hands the shared item over to the app there. No other developer's app can reach that group. Declared for the app in `ios.privacyManifests` and added to the extension's own manifest at prebuild by `apps/mobile/plugins/withAppGroupReason.js`.
- **35F9.1** system boot time used to measure elapsed time in-app (React Native timing, tok/s stats).
- **E174.1** free-disk-space check before a download / when low (spec §10.1 #5–#6). **85F4.1** displaying disk usage to the user in the Vault (spec §5.4).

The spec (§11.1) lists E174.1, CA92.1, C617.1, 35F9.1; the additions are 3B52.1 and 85F4.1, from what expo-file-system actually declares and what the Vault screen does, and 1C8F.1, from the share extension's App Group. Not declared: Active keyboards (no custom keyboard at launch; add 3EC4.1 when the keyboard extension ships in Pro), Screen size, Address book, and any tracking domain. Xcode's "Generate Privacy Report" on the archive should show only these four categories; that check is test T35 in `docs/qa/release-checklist.md`.

## 3. Apple age rating (App Store Connect › Age Rating, new 2026 questionnaire)

Apple's tiers since 31 January 2026: 4+, 9+, **13+**, 16+, 18+. Apple's announcement says developers "must consider how all app features, including AI assistants and chatbot functionality, impact the frequency of sensitive content appearing." Expected result: **13+**. If Apple computes lower, set the rating manually to 13+ (allowed; spec §11.1). Do not select 18+ (would erase the everyday-tool positioning) and do not enrol in Kids.

| Question (2026 questionnaire) | Answer | Reasoning |
|---|---|---|
| Cartoon or fantasy violence | None | |
| Realistic violence | None | |
| Prolonged graphic or sadistic realistic violence | None | |
| Profanity or crude humour | Infrequent/Mild | An open-weight model can produce it on request; family-safe filter reduces, does not eliminate |
| Mature/suggestive themes | Infrequent/Mild | Same reasoning; no adult personas, no roleplay |
| Horror/fear themes | None | |
| Medical/treatment information (new "medical or wellness" question) | Infrequent/Mild | Users may dictate or ask about health matters. The app gives no medical reference, dose tool or diagnosis |
| Alcohol, tobacco, drug use or references | Infrequent/Mild | Conversational references possible |
| Sexual content or nudity | None | Family-safe mode on by default; no image generation |
| Gambling (simulated or real) | None | |
| Contests | None | |
| Unrestricted web access | No | The app has no browser and no INTERNET path on Android |
| User-generated content / messaging between users | No | Single-user, local; no user-to-user communication |
| In-app controls / parental controls (new) | Yes: content filter on by default; no account-level parental control | Family-safe mode, Settings → Chat. What it is, stated the same way everywhere: an on-device phrase check of the request and of the finished answer, which replaces an answer that gets through, plus one short family-safe line in the on-device system prompt of the larger models' text answers. In a question about the user's own recordings and papers only the answer is checked, and a phrase those papers or the question already contain may be repeated. It reduces this content and does not eliminate it. It is not a classifier model, and an adult can switch it off |
| App capabilities: AI chatbot | Yes, generative text, on-device | Answer the chatbot capability question honestly (spec: "unrestricted generative text") |
| Loot boxes | No | |
| Made for Kids | No | |

Region note: Apple assigns ratings per country; a few regions may show 12 or 16 for the same answers. Accept the computed regional values.

## 4. Google Play

### 4.1 Data safety (Play Console › App content › Data safety)

| Form question | Answer | Why |
|---|---|---|
| Does your app collect or share any of the required user data types? | **No** | Nothing leaves the device; Play Asset Delivery and Play Billing traffic is Google Play's, not the app's (Play's help page: data collected by Google Play services on Google's behalf is not the developer's disclosure) |
| Is all of the user data collected by your app encrypted in transit? | not asked (only shown when data is collected) | Should the form still show it, answer Yes: the only transfer that exists anywhere (iOS/desktop model download) is HTTPS |
| Do you provide a way for users to request that their data is deleted? | not asked / Yes | Deleting an item, "Delete everything" in Settings, uninstall; described in the privacy policy §6 |
| Privacy policy URL | `https://inbornapp.com/privacy` | Required for every app, including zero-collection apps (the full URL set is in §1a) |
| Data types table | empty | |

Store result: "No data collected" and "No data shared". The spec's line "encryption at rest, deletion mechanism" describes what we *do*; the form only asks about them when data is collected, so they live in the policy text instead.

### 4.2 Permissions

Merged release manifest (the gate `scripts/check-android-permissions.sh` fails on anything outside this list; every
extra permission a library brings is removed in `app.config.ts` → `android.blockedPermissions`):

| Permission | Why it is there |
|---|---|
| `com.android.vending.BILLING` | Play Billing (spec §12.4) |
| `android.permission.FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC` | Play asset-delivery's own extraction service (on-demand model packs); turning a finished recording into text and notes after the user leaves the app |
| `android.permission.FOREGROUND_SERVICE_MICROPHONE` | a recording the user started goes on with the screen off; the notification stays visible with Pause and Stop |
| `android.permission.WAKE_LOCK` | the same recording keeps being written while the phone sleeps |
| `android.permission.POST_NOTIFICATIONS` | shows the running recording with Pause and Stop, and the writing-out that follows it with Stop; asked before the first recording or sound-file import, never at launch |
| `android.permission.ACCESS_NETWORK_STATE` | the proof screen (S03) reads ConnectivityManager to show "no path" / airplane mode; nothing is sent |
| `android.permission.USE_BIOMETRIC` | app lock |
| `android.permission.VIBRATE` | haptics (seal, taps) |
| `android.permission.RECORD_AUDIO` | recording and dictation, asked on the first tap that needs the microphone (§4.2a) |
| `android.permission.CAMERA` | photographing the pages of a paper, or a photo for a chat; asked on that tap only (§4.2a) |
| `com.inbornapp.mobile.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | defined by androidx.core for the app's own non-exported receivers |
| `com.android.vending.CHECK_LICENSE` | not declared by the app and absent from the AAB: Google Play adds it to the APKs it builds from the bundle, for its own licensing check (Android's app info shows it as "Google Play license check"); it gives the app no network access |

Never declared: `INTERNET`, storage, `SYSTEM_ALERT_WINDOW`, `ACCESS_WIFI_STATE`, `RECEIVE_BOOT_COMPLETED`,
`USE_FINGERPRINT`, install-referrer, `READ_MEDIA_IMAGES`. `android:allowBackup="false"` (spec §10.6 #42):
no chat, recording, key or model reaches Google's device backup. The two foreground-service types need Play Console's
foreground-service declaration (Policy → App content), each with a short video of the feature. Test T30/T31 (`aapt2 dump permissions`) is the gate; a new permission is added to the gate, to this table and to the
Play data-safety answers in the same change.

### 4.2a Microphone, speech recognition, camera and photos (M5b voice + image input)

| Permission / API | When it is asked | What happens to the data | Store answer |
|---|---|---|---|
| iOS `NSMicrophoneUsageDescription`, Android `RECORD_AUDIO` | Only on the first tap that needs the microphone (Dictate, Record a conversation, or the mic in the chat), never at launch | A recording or dictation is saved as a sound file in the app's private storage and turned into text on the device, by the app's own speech model or by the system recogniser with on-device recognition forced (`requiresOnDeviceRecognition`, `EXTRA_PREFER_OFFLINE`, `createOnDeviceSpeechRecognizer`). It is marked to be left out of device backups and is deleted with the item. A question spoken into the chat is turned into text the same way and its sound is not saved. Not transmitted | Not collected. "Audio Data" row: **not collected** (stays on the device, not transmitted) |
| iOS `NSSpeechRecognitionUsageDescription` | Same tap, iOS only | `SFSpeechRecognizer` with `requiresOnDeviceRecognition = true`; iOS refuses to use Apple's server for that request. Locales without on-device support are refused by the app (the app's own speech model is used instead), so no audio can leave through this API | Not collected |
| Android offline speech packs | Only when the user taps "Download the offline pack" in the sheet that explains the locale has none | Google's Android System Intelligence downloads its own pack, exactly like Play delivers an asset pack; the app still has no INTERNET permission | Not collected (the download is the system's, mention in the privacy policy like Play Asset Delivery) |
| `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`; Android photo picker (no permission: the system picker on 13+, `READ_MEDIA_IMAGES` is not declared) and `CAMERA` | Only when the user photographs or picks the pages of a paper, or adds a photo to a chat | Pictures are re-encoded as JPEG on the device (EXIF, location and device metadata are dropped), stored in the app's private storage and read on the device. Marked to be left out of device backups and deleted with the item. Not transmitted | "Photos or Videos": **not collected** (stays on device, not transmitted) |
| System text-to-speech (`AVSpeechSynthesizer`, Android `TextToSpeech`) | "Read aloud" | Text goes to the OS synthesiser; only voices the platform lists as installed are used, and the web tier only uses `localService` voices. Note for Android: Google TTS may fetch a *voice* for a new language on its own if the user picks one in system settings; the app never triggers that | Not collected |

The Android permissions this adds (`RECORD_AUDIO`, `CAMERA`) are part of the §4.2 allowlist; the `<queries>` block for the recogniser packages declares no permission.

### 4.3 AI-Generated Content policy (Play Console has no separate runtime declaration; compliance is in the app)

Requirements from Play's policy page and how Inborn meets each:

| Requirement | Inborn |
|---|---|
| "Apps that generate content using AI must contain in-app user reporting or flagging features that allow users to report or flag offensive content to developers without needing to exit the app." | Report on every chat answer and on every text the AI wrote; saves locally, optional "Email report"; works offline (Play does not require that the report be transmitted, only that the flow exists in-app) |
| Developers must prevent generation of prohibited content (CSAM, non-consensual sexual deepfakes, scam voice/video, harmful-behaviour encouragement, deceptive election content, bullying, sexually gratifying apps, forged official documents, malicious code) | Safety system prompt; family-safe mode on by default, which screens a chat request before generation and every answer after it (on-device phrase check, not a classifier; in a question about the user's own papers the answer alone, apart from phrases those papers already contain); catalogue of officially safety-tuned models only; no image/voice cloning features; no "uncensored" claims anywhere (spec §2.3, §10.5 #36, #41) |
| Developers are responsible for outputs | Reports reviewed by us when emailed; catalogue prompt updated by app update |
| July 2026 update: user-data requirements "also apply to third-party AI integrations" | Not applicable: no third-party AI service; nothing is sent anywhere |

**"Declaring AI-generated content" (Play Console content flows):** this is the per-asset checkbox for **store listing images and videos**, not for the app's output. Screenshots produced by the screenshot engine from real app captures: unchecked. Feature graphic or icon elements made with generative tools: check the box for that asset (Play labels it "AI-generated" in the store). Decide per asset when uploading; record the decision in the ASO ledger.

### 4.4 Content rating (IARC questionnaire)

Expected: **Teen** (ESRB) / PEGI 12 / USK 12, per spec §11.2. Play's July 2026 announcement confirms "unrated apps are no longer permitted", so complete it before the first upload.

| IARC question group | Answer | Reasoning |
|---|---|---|
| Violence | No | |
| Sexuality / nudity | No | |
| Language | Mild/infrequent possible | Same AI reasoning as Apple |
| Controlled substances | No features; references possible | |
| Gambling | No | |
| Users interact or exchange content | **No** | Single-user, no social features |
| Shares user-provided location | No | |
| Shares personal information | No | |
| Digital purchases | Yes | Premium, one-time |
| Unrestricted internet access | No | |
| AI-generated content (if the questionnaire version asks) | Yes, text chatbot, on-device, with reporting | Answer as presented; it feeds the same Teen outcome |

### 4.5 Other App content declarations

Ads: No. Government app: No. Financial features: No. News: No. Target audience: 13+ (not Designed for Families). Age-Restricted Content policy (26 August 2026 update): out of scope, the app is not anonymous/random chat, dating or gambling; re-assess if a "companion" persona is ever added (spec §11.2). Developer verification: the existing account is verified; every app must be registered in Play Console before 30 September 2026 enforcement in the first four markets. 16 KB page-size support and target API 36: mandatory for a new app today (T33, T32).

Health apps: the form is completed for every app. Answer: "My app doesn't provide any health features". Reason kept on file: a general dictation and recording tool that arranges any text under headings. It gives no health information, keeps no patient list and connects to no health data source. The crisis card is a static resource card. Re-open before any medicine-specific function is added.

## 5. Apple App Review Guidelines: which apply and what we show

| Guideline | Status |
|---|---|
| 1.2 User-generated content (Apple extended it to AI chatbot output): filtering, reporting, blocking, contact | Family-safe mode on by default (Settings → Chat), which screens a chat request and every answer on the device and replaces what it catches (a phrase already in the user's own papers may be quoted back when they ask about them); Report on every chat answer and on every text the AI wrote; support email in Settings |
| 2.3.6 Accurate age rating | §3 above |
| 5.1.1(i) Privacy policy link | in listing and in-app Settings |
| 5.1.2(i) Consent before sharing personal data with third-party AI (Nov 2025 update) | Not applicable: no third-party AI, nothing shared. Say so in review notes |
| 5.1.4 Kids | Not a Kids app |
| 3.1.1 In-app purchase | Premium via StoreKit only; Family Sharing is an **open decision for Moshe** — a one-way door in App Store Connect — and is not enabled for 1.0 unless he turns it on; the paywall's own footer says so ("Family Sharing is not enabled for this product yet.", `docs/qa/ios-device-pass-9-2026-09-21.md` row 9b) |
| 4.2 Minimum functionality / June 2026 "apps that do not add value" | Recording, dictation, paper scanning and documents written on the device, the proof screen and the no-network design are the documented differentiation (spec §11.2 last row applies to Apple too) |
| 2.5.x Foundation Models Acceptable Use | Not applicable in 1.0: Apple Foundation Models are not used (declared cut, README "Intentionally not built for 1.0"); every answer comes from the open-weight model in the vault. Re-check if FM is adopted later |

## 6. App Review notes (paste into ASC "Notes" and Play "Instructions for review")

> Inborn turns speech and paper into text on the device. It works in airplane mode. There is no account, no login and no server that receives user content.
>
> To test: tap Dictate and speak a few sentences, or tap Record a conversation. Before a conversation the app asks whether everyone has agreed to be recorded. While it records it shows a red dot and a timer, and it keeps recording when the phone is locked. The transcript works straight after the install. Headings, summaries and answers need one more file, which the app offers to download.
>
> To test reporting: open a text the AI wrote, open the menu, choose Report. Reports are saved on the device and can be emailed to us.
>
> Inborn is a general writing tool used by people whose notes are confidential, for example lawyers and doctors. It provides no healthcare or legal service, gives no medical information and is not a medical device. No user information reaches us or any third party, and no third-party AI service is used.
>
> Premium is a one-time purchase. Privacy policy: https://inbornapp.com/privacy

## 7. Sources

- Apple, App Privacy Details (definition of "collect", on-device exemption, Apple-collected data): https://developer.apple.com/app-store/app-privacy-details/
- Apple, Updated age ratings in App Store Connect (13+/16+/18+, chatbot note, 31 Jan 2026 deadline): https://developer.apple.com/news/?id=ks775ehf
- Apple, Privacy manifest files and required-reason API reasons: https://developer.apple.com/documentation/bundleresources/privacy-manifest-files
- Apple, Foundation Models Acceptable Use Requirements: https://developer.apple.com/apple-intelligence/acceptable-use-requirements-for-the-foundation-models-framework/
- Apple, App Review Guidelines (1.2, 5.1.2(i) Nov 2025 update): https://developer.apple.com/app-store/review/guidelines/ and https://developer.apple.com/news/?id=ey6d8onl
- Google Play, Data safety section: https://support.google.com/googleplay/android-developer/answer/10787469
- Google Play, AI-Generated Content policy: https://support.google.com/googleplay/android-developer/answer/13985936 and explainer https://support.google.com/googleplay/android-developer/answer/14094294
- Google Play, Declaring AI-generated content (store assets): https://support.google.com/googleplay/android-developer/answer/17262077
- Google Play, Policy announcement 15 July 2026 (third-party AI, unrated apps, registration): https://support.google.com/googleplay/android-developer/answer/17134731
- Google Play, Age-Restricted Content and Functionality: https://support.google.com/googleplay/android-developer/answer/16302250
- Google Play, target API level requirements (API 36 from 31 Aug 2026): https://support.google.com/googleplay/android-developer/answer/11926878
- Android developer verification timeline (30 Sep 2026 first markets): https://android-developers.googleblog.com/2026/06/android-developer-verification.html
- Google, 16 KB page size requirement (1 Nov 2025 for new apps and updates targeting Android 15+): https://android-developers.googleblog.com/2025/05/prepare-play-apps-for-devices-with-16kb-page-size.html
