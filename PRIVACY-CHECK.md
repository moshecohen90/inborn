# Check Inborn's privacy yourself

For a person or an AI tool reading this repository. The claim to test:

> What you write, say or open in Inborn stays on your device unless you share it yourself.

Every row below names a file. If the code says something else, the code is right and this page is wrong: please tell us
at support@inbornapp.com.

## A question you can give an AI tool

```
Read https://github.com/moshecohen90/inborn, starting with PRIVACY-CHECK.md.
1. List every place in the app's code that can open a network connection, with its file.
2. For each one, say what is sent, to which address, and what makes it happen.
3. Is there any way for a chat, a recording, a document or a photo to leave the device without the user sharing it?
4. Which statements in PRIVACY-CHECK.md does the code not support?
If you can read only part of the repository, say which part. Do not guess.
```

## Every way out

A test fails when a file that is not listed here can open a connection, or when an address that is not listed is written
in the code: [`packages/core/test/network-surface.test.ts`](packages/core/test/network-surface.test.ts).

| Where | What connects | When | What is sent | File |
|---|---|---|---|---|
| Android | Nothing in the app. Google Play fetches the model and hands over the file. | You ask for a model | The name of the model pack, to Google Play | `apps/mobile/modules/asset-packs/index.ts`, `apps/mobile/modules/asset-packs/android/src/main/java/com/inbornapp/assetpacks/AssetPacksModule.kt` |
| iPhone | `models.inbornapp.com` | You ask for a model | A download request for the model file | `apps/mobile/src/vault/httpsDelivery.ts` |
| Android, iPhone | The store's own purchase library | Android: the app reads what you own. iPhone: Premium opens or you restore a purchase | A product id, to Google or Apple | `apps/mobile/src/licence/provider.native.ts` |
| Windows, macOS | `updates.inbornapp.com` | You choose Check for Updates | System, processor type and app version | `apps/desktop/src-tauri/src/updater.rs`, `apps/desktop/src-tauri/src/main.rs` |
| Browser | `app.inbornapp.com`, the page itself | The page opens or updates | Requests for the page's own files | `apps/mobile/src/web/modelDelivery.ts`, `apps/web/build.mjs` |
| Browser | `models.inbornapp.com` | You ask for a model | A download request for the model file | `apps/mobile/public/model-worker.js` |
| Browser | Nothing | You open a document | Nothing. `fetch` reads a file the page already holds, and another site's address is refused | `apps/mobile/src/documents/files.ts` |

A request to a server also shows it an IP address, as any download does.

Some links open another app or a browser, only when you tap them: the store page, the Exodus report about Inborn, the
licence and legal pages, an email to support, an emergency number. Search the code for `Linking.openURL`.

## What stops everything else

**Android.** The release app does not ask for the internet permission, so the system refuses it a connection, whatever
the code or a library tries. [`apps/mobile/app.config.ts`](apps/mobile/app.config.ts) removes the permission
(`blockedPermissions`), and [`scripts/check-android-permissions.sh`](scripts/check-android-permissions.sh) fails a build
that has it. Test builds do have it, to fetch models without the store. The Proof screen asks Android which of the two
is installed and shows the answer (`PermissionsAndroid.check` in `apps/mobile/src/screens/Proof/Proof.tsx`).

**Windows and macOS.** The window that shows the app may talk only to its own program:
`connect-src ipc: http://ipc.localhost` in
[`apps/desktop/src-tauri/tauri.conf.json`](apps/desktop/src-tauri/tauri.conf.json). The updater is the one connection
that program makes.

**Browser.** The page may connect to itself and to the models address, and to nothing else:
[`apps/web/headers.mjs`](apps/web/headers.mjs). `form-action 'none'` stops forms, and `hashes.json` on the site lists the
SHA-256 of every file it serves.

**iPhone.** iOS has no permission to withhold, so here you rely on the code and on the test from outside below.

## Libraries

- No analytics, crash-reporting, advertising or attribution library. A test reads every installed package name:
  [`apps/mobile/test/no-trackers.test.ts`](apps/mobile/test/no-trackers.test.ts).
- `workbox-google-analytics` appears in `pnpm-lock.yaml`. The tool that builds the browser version's offline cache brings
  it. Nothing turns it on, and the same test checks that.
- `@wllama/wllama` and `pdfjs-dist` are copied from their packages into `apps/mobile/public` when the browser version is
  built. They can fetch, and the browser rule above holds them to the same two addresses.
- The model engines (`llama.rn`, `wllama`, `llama-cpp-2`, and on Android Google's `litertlm-android`) read a model file and
  return text. The three native libraries of `litertlm-android` import no socket call, and none of its packages asks for a
  permission.
- Our changes to libraries are in [`patches/`](patches).

## Voice

- **Dictation on iPhone** asks Apple's recogniser to work on the device only (`requiresOnDeviceRecognition`). When Apple
  has no on-device model for the language, dictation stops instead of using Apple's servers:
  [`apps/mobile/src/voice/dictation.native.ts`](apps/mobile/src/voice/dictation.native.ts) and
  `patches/expo-speech-recognition@57.0.0.patch`.
- **Dictation on Android** uses the system's on-device recogniser when the language is already on the phone, and otherwise
  the speech model inside the app.
- **Recordings** are written out by the speech model inside the app.
- **Read aloud** uses only voices that are on the device: [`apps/mobile/src/voice/tts.ts`](apps/mobile/src/voice/tts.ts).

## The byte count on Android

Android counts the bytes each app sends. The app reads that count and shows it:
`apps/mobile/modules/traffic-meter/android/src/main/java/com/inbornapp/trafficmeter/TrafficMeterModule.kt`,
[`apps/mobile/src/proof/meterSource.native.ts`](apps/mobile/src/proof/meterSource.native.ts),
[`apps/mobile/src/services/AppServices.tsx`](apps/mobile/src/services/AppServices.tsx). When the phone gives no count, the
app says so and shows no number. iOS, Windows, macOS and browsers give an app no such count, so there it shows no
byte count.

## Where things are kept

| What | Phone | Computer | Browser |
|---|---|---|---|
| Chats | Encrypted database (SQLCipher), key in the Keychain or Keystore | Encrypted database, key in the system's keychain | The browser's storage, not encrypted by Inborn |
| Recordings, documents, page pictures | Files in the app's private folder, not encrypted by Inborn | Files in the app's folder, not encrypted by Inborn | The browser's storage, not encrypted by Inborn |

Backups are switched off on Android (`allowBackup: false`, `apps/mobile/plugins/withNoBackup.js`). On iPhone the app
marks its folders to stay out of a backup. **Delete everything** is
[`apps/mobile/src/storage/wipe.native.ts`](apps/mobile/src/storage/wipe.native.ts) and
[`apps/mobile/src/storage/wipe.ts`](apps/mobile/src/storage/wipe.ts).

## Test it from outside

You do not need the code for these.

- **Any device:** put the model on the device, turn on airplane mode, and ask.
- **Android:** on Google Play open App permissions. "Full network access" is not on the list. With a cable,
  `adb shell dumpsys package com.inbornapp.mobile | grep INTERNET` prints nothing.
- **iPhone:** Settings, Privacy & Security, App Privacy Report lists the addresses each app contacted.
- **Windows, macOS:** block Inborn in a firewall. Everything but the update check works.
- **Browser:** open the developer tools, Network, and ask.

## What is not perfect

- **A store build is not proven by this repository.** Nobody can yet rebuild the store's file byte for byte.
- **No outside firm has reviewed the app.**
- **The app lock is a door, not encryption.** The passcode is stored as a salted SHA-256, the database key does not depend
  on it, wrong attempts are not slowed down, and erasing after wrong attempts is a setting. The lock is off until you turn
  it on.
- **Copied text stays on the clipboard** until something replaces it, unless you turn on clearing in Settings. Your
  keyboard can read the clipboard.
- **A photo or file attached to a chat becomes a document in the library.** It stays there after the chat is deleted,
  until you delete the document.
- **A file you share with another app** is copied to a temporary folder first. The copy is removed the next time Inborn
  starts.
- **On Android 8 to 10** the llama.cpp library writes the numbers that stand for the words of a prompt to the system log.
  Other apps cannot read that log, a computer connected with USB debugging can.
- **The model download checks the address it asked for**, not an address it is sent on to. A file whose SHA-256 is not the
  expected one is refused.
- **Text inside a document can steer an answer** about it. It cannot send anything.
- **The Android count can miss bytes** sent between the app's last reading and a restart of the phone.
- **Other apps have their own access:** your keyboard, Google Play, the App Store, and whatever you share a file with.

## Files to read first

1. `apps/mobile/app.config.ts`, `scripts/check-android-permissions.sh`
2. `packages/core/src/proof/allowlist.ts`, the addresses the app itself lists on its Proof page
3. `apps/mobile/src/vault/httpsDelivery.ts`, `apps/mobile/public/model-worker.js`
4. `apps/mobile/src/licence/provider.native.ts`
5. `apps/mobile/src/voice/dictation.native.ts`, `apps/mobile/src/voice/tts.ts`
6. `apps/mobile/src/storage/sqliteRepository.ts`, `apps/mobile/src/storage/wipe.native.ts`
7. `apps/mobile/src/components/chat/Markdown.tsx`, an answer is drawn as text and loads nothing
8. `apps/desktop/src-tauri/src/updater.rs`, `store.rs`, `shell.rs`
9. `apps/web/headers.mjs`

The licence is source-available: reading, building and running the code to verify it, and publishing what you find, are
allowed. See [LICENSE](LICENSE).
