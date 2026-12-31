# Inborn

An AI app that runs on your own device: Android, iPhone, Windows, macOS and the browser.

Inborn says that what you write, say or open in it stays on the device unless you share it yourself.
This page is not evidence of that. The code is.

## What can connect, and when

| Where | Connections |
|---|---|
| Android | None. The release app has no internet permission, so Android refuses it a connection. Google Play delivers the model after install. |
| iPhone | `models.inbornapp.com`, when you ask for a model. The App Store, when you open Premium or restore a purchase. |
| Windows, macOS | `updates.inbornapp.com`, when you choose Check for Updates. A model is a file you import. |
| Browser | The page itself and its updates, and `models.inbornapp.com` when you ask for a model. |

The app has no analytics, crash-reporting, advertising or attribution library on any platform.

## The number the app shows

Android counts the bytes each app sends, and Inborn shows that count. iOS gives an app no such count, so on iPhone
Inborn lists the model downloads it made and shows no number.

## Check it

**[PRIVACY-CHECK.md](PRIVACY-CHECK.md)** lists every file that can open a connection, what stops the rest, how to test
the app from outside, and what we know is not perfect. It is written for a person or an AI tool reading this repository.
A test fails when a new file can open a connection and is not on that list:
[`packages/core/test/network-surface.test.ts`](packages/core/test/network-surface.test.ts).

Read these first:

1. [`apps/mobile/app.config.ts`](apps/mobile/app.config.ts) removes the Android internet permission
2. [`scripts/check-android-permissions.sh`](scripts/check-android-permissions.sh) fails a build that has it
3. [`apps/mobile/src/vault/httpsDelivery.ts`](apps/mobile/src/vault/httpsDelivery.ts) the model download
4. [`apps/mobile/src/licence/provider.native.ts`](apps/mobile/src/licence/provider.native.ts) the store
5. [`apps/mobile/src/voice/dictation.native.ts`](apps/mobile/src/voice/dictation.native.ts) dictation on the device
6. [`apps/desktop/src-tauri/src/updater.rs`](apps/desktop/src-tauri/src/updater.rs) the update check

`docs/` holds the test evidence and is large. To fetch only the code:

```
git clone --depth 1 --filter=blob:none --sparse https://github.com/moshecohen90/inborn
cd inborn
git sparse-checkout set apps packages scripts patches docs/legal
```

Then, with Node 20.19.4 or newer:

```
corepack enable
pnpm install
pnpm --filter @inborn/core exec vitest run network-surface exit-meter
```

## What this repository cannot show

That the app in a store was built from this commit. What other apps do: the keyboard, Google Play and the system's
speech engine have their own internet access.

## Where things are

| Folder | What it holds |
|---|---|
| `apps/mobile` | The app: Android, iPhone, and the screens the browser and the computer app reuse |
| `apps/desktop` | The Windows and macOS shell, in Rust |
| `apps/web`, `apps/site` | Building the browser version, and the website |
| `packages/core` | Everything without a screen: questions, documents, models, licence, storage rules |
| `packages/i18n`, `packages/ui` | The app's words in each language, and its shared look |
| `docs/engineering-log.md` | How the app was built and tested, in order |

## Licence

You may read this code, build it to check it, and publish what you find. It is source-available, under the
[Inborn Source-Available Licence](LICENSE), and it is not free to copy, change or sell.
