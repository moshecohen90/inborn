# Inborn third-party licences

Spec basis: §11.4 (model and component licences), §6.1–§6.2 (catalogue), §5.5–§5.6 (documents and voice). Inventory taken 5 September 2026 in the `legal-docs` worktree with `pnpm licenses list --json` (534 packages, 447 MIT) and `--prod` (438 packages), plus a manual read of every native and model licence. Machine-readable twin: `NOTICE.json` (what the in-app Licences screen renders).

Rule from the spec: anything we bundle or serve from our CDN makes us a distributor, so every such component appears on the in-app Licences screen with name, licence, link and obligations. A model the user fetches from Hugging Face is shown its licence and must tap to accept; that acceptance is theirs, and the screen still lists it once installed.

## 1. Conclusion

**Nothing in the shipped tree conflicts with a closed-source Pro app.** Every runtime component is MIT, Apache-2.0, BSD-2/3, ISC, 0BSD, OFL-1.1 or public domain, except Eigen inside Google's LiteRT on Android, which is MPL-2.0. Obligations are attribution only (copyright notice + licence text; Apache-2.0 additionally requires passing along NOTICE files and marking modified files, and we modify none); for Eigen, unmodified, also a line saying where its source is. Four items need care and are called out in §5: copyleft components that must never be linked (espeak-ng GPL-3), a dual-licensed dev dependency where we elect BSD (node-forge), MPL-2.0 build tools that never ship, and the model families the spec keeps out of the default catalogue (Gemma terms, Llama Community License, LFM, MRL).

## 2. Models (shipped or served from `models.inbornapp.com`)

| Tier / role | Model | Licence | Rights holder / attribution line | Obligations as distributor | Status |
|---|---|---|---|---|---|
| T0 Instant | Qwen3.5-0.8B (GGUF Q4_K_M) | Apache-2.0 | Alibaba Cloud / Qwen team. https://huggingface.co/Qwen/Qwen3.5-0.8B | Include LICENSE + NOTICE text; attribution; no use restrictions passed on | catalogue (browser and desktop) |
| T1 Fast | Qwen3.5-2B | Apache-2.0 | https://huggingface.co/Qwen/Qwen3.5-2B | same | catalogue (browser and desktop) |
| Writer (iPhone and iPad) | Ternary Bonsai 2 4B (GGUF, Q2_0) | Apache-2.0 | Prism ML. https://huggingface.co/prism-ml/Ternary-Bonsai-2-4B-gguf | LICENSE + attribution | catalogue (iPhone and iPad) |
| Writer (Android) | Gemma 4 E4B and E2B (LiteRT-LM files `gemma-4-E4B-it.litertlm`, `gemma-4-E2B-it.litertlm`) | Apache-2.0 | Google DeepMind; converted by `litert-community`. https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm, https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm | LICENSE + attribution; the attribution line names who converted the file. Shipped unchanged: cut into pieces for Google Play and joined again on the phone, checked by sha256. The publisher's pages carry no NOTICE file | catalogue (Android) |
| T2 Sharp | Qwen3.5-4B | Apache-2.0 | https://huggingface.co/Qwen/Qwen3.5-4B | same | catalogue (browser and desktop) |
| T2 alt | Phi-4-mini-instruct 3.8B | MIT | Microsoft. https://huggingface.co/microsoft/Phi-4-mini-instruct/blob/main/LICENSE | Copyright notice on the Licences screen | catalogue (browser and desktop) |
| T2 alt | SmolLM3-3B | Apache-2.0 | Hugging Face TB. https://huggingface.co/HuggingFaceTB/SmolLM3-3B | LICENSE + attribution | planned |
| T3 Power | Qwen3.5-9B | Apache-2.0 | https://huggingface.co/Qwen/Qwen3.5-9B/blob/main/LICENSE | same as Qwen above | planned |
| T3 alt | Ministral 3 8B | Apache-2.0 per spec §6.1 | Mistral AI | **Verify at the exact HF repo before adding**: older Ministral 8B (2410) was MRL (non-commercial), which is out of the catalogue by rule | planned |
| T4 Studio | Muse Glimmer 30B | Apache-2.0 per spec §6.1 | Meta | **Verify licence text at the source before adding**; if it is a Llama-style community licence, "Built with …" and AUP obligations apply | planned |
| Vision | Qwen3.5 mmproj files | Apache-2.0 | same repo as the base model | same | catalogue (browser and desktop) |
| Embeddings (document index) | multilingual-e5-large-instruct (GGUF Q6_K) | MIT | Microsoft. https://huggingface.co/intfloat/multilingual-e5-large-instruct | Copyright notice on the Licences screen | catalogue (browser and desktop) |
| Embeddings (Pro) | Qwen3-Embedding-0.6B | Apache-2.0 | https://huggingface.co/Qwen/Qwen3-Embedding-0.6B | same | planned |
| Embeddings (low-end) | all-MiniLM-L6-v2 | Apache-2.0 | sentence-transformers / UKPLab | same | planned |
| Speech-to-text | whisper base / small (ggml) | MIT | OpenAI (weights and code). https://github.com/openai/whisper/blob/main/LICENSE | Copyright notice | base ships in the app, small in the catalogue |
| Speech-to-text (14 languages) | Cohere Transcribe 2.0 nano (decoder and encoder, GGUF) | Apache-2.0 | Cohere. https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano | LICENSE + attribution; the attribution line says the file is a converted and quantized build published by ggml-org | catalogue |
| TTS (desktop Pro) | Kokoro-82M (ONNX) | Apache-2.0 | hexgrad | Attribution. **Do not ship espeak-ng (GPL-3) as G2P**; use misaki (MIT) or another permissive G2P | planned |
| VAD | Silero VAD | MIT | Silero team | Copyright notice | ships in the app |
| Platform | Apple Foundation Models | Apple platform terms | Apple | Not redistributed; Acceptable Use Requirements apply (no medical/legal/financial autonomous outputs, no adult content, no dependency loops). Not used in Work medical/legal flows | not shipped in 1.0 (adapter exists for the iOS 26 simulator only; declared cut) |
| Platform | Gemini Nano (AICore) | Google platform terms | Google | Not redistributed; foreground only | planned |

Not in the default catalogue and why (spec §11.4): Gemma ≤3 / 3n / EmbeddingGemma / ShieldGemma (Gemma Terms of Use: use restrictions must be passed on as enforceable terms and a copy delivered; gated on HF); Llama 3.x/4 (Llama Community License: "Built with Llama" notice, derivative naming, AUP); LFM2/LFM2.5 (free below US$10M annual revenue, review at growth); Mistral models under MRL (non-commercial). Gemma 4 is Apache-2.0 and is the writer on Android phones. Any of these appearing in the catalogue re-opens this document.

## 3. Native and engine components (compiled into the app)

| Component | Version | Licence | Attribution | Notes |
|---|---|---|---|---|
| llama.cpp / ggml | vendored by llama.rn 0.13.1 and wllama 3.6.1 | MIT | Copyright (c) 2023-2026 The ggml authors (Georgi Gerganov) | LICENSE text on the Licences screen |
| llama.rn | 0.13.1 | MIT | Copyright (c) 2023 Jhen-Jie Hong (mybigday). https://github.com/mybigday/llama.rn | No privacy manifest shipped by the pod; see `app-privacy-details.md` |
| wllama (+ wllama-compat) | 3.6.1 | MIT | ngxson. https://github.com/ngxson/wllama | WebAssembly build of llama.cpp served from our origin |
| whisper.cpp (via whisper.rn) | whisper.rn 0.7.4 | MIT | ggml-org | |
| OpenCC character and phrase tables | 1.4.2 | Apache-2.0 | BYVoid and the OpenCC contributors. https://github.com/BYVoid/OpenCC | Data only, converted to one file; puts Chinese dictation into Traditional characters. Licence text on the Licences screen |
| Tesseract OCR + `tessdata_fast` language files | Android: 5.5.1 via tesseract4android 4.9.0; iOS: 4.1; language files 4.1.0 (`apps/mobile/modules/doc-extract/ocr-files.json`) | Apache-2.0 | The Tesseract OCR authors; Adaptech s.r.o. https://github.com/adaptech-cz/Tesseract4Android | Licence text on the Licences screen |
| Leptonica (inside Tesseract) | 1.85.0 | BSD-2-Clause | Copyright (C) 2001-2020 Leptonica | Notice + disclaimer |
| PdfBox-Android | 2.0.27.0 | Apache-2.0 | Copyright 2014 The Apache Software Foundation; Tom Roush. https://github.com/TomRoush/PdfBox-Android | Android only; NOTICE file kept |
| LiteRT-LM (`com.google.ai.edge.litertlm:litertlm-android`) | 0.21.0 | Apache-2.0 | Google LLC. https://github.com/google-ai-edge/LiteRT-LM | Android only. The package's LICENSE and THIRD_PARTY_NOTICE.txt are copied into the app at build time and open on the Licences screen. Contains Eigen (MPL-2.0), source at https://eigen.googlesource.com/mirror/ |
| LiteRT (`com.google.ai.edge.litert:litert-ynnpack`, `litert-gpu`) | 2.5.0 | Apache-2.0 | Google LLC. https://github.com/google-ai-edge/LiteRT | Android only, same treatment. The notice file also lists build tools under GPL; the libraries we ship hold no GNU runtime (checked 31 December 2026: they need only Android's own system libraries) |
| Gson (needed by LiteRT-LM) | 2.14.0 | Apache-2.0 | Copyright 2008 Google Inc. https://github.com/google/gson | Android only |
| SQLCipher (via expo-sqlite `useSQLCipher: true`) | bundled in expo-sqlite 57.0.2 | BSD-2-Clause | Copyright (c) 2025, ZETETIC LLC. https://github.com/sqlcipher/sqlcipher/blob/master/LICENSE.md | Notice + disclaimer in docs/Licences screen; "Zetetic" name not used to endorse |
| SQLite | bundled | Public domain | | No obligation |
| React Native | 0.86.3 | MIT | Meta Platforms, Inc. | ships four privacy manifests (see app-privacy-details) |
| Hermes | bundled with RN | MIT | Meta | |
| Expo SDK modules, incl. expo-router | 57.x | MIT | 650 Industries, Inc. (Expo) | |
| react-native-safe-area-context | 5.7.0 | MIT | Th3rd Wave | |
| react-native-web | 0.21.2 | MIT | Nicolas Gallagher | web only |
| react-native-svg | 15.15.4 | MIT | Copyright (c) 2015-2016 Horcrux |  |
| react-native-screens | 4.26.2 | MIT | Copyright (c) 2018 Software Mansion |  |
| react-native-gesture-handler | 2.32.0 | MIT | Copyright (c) 2016 Software Mansion |  |
| react-native-reanimated / react-native-worklets | 4.5.1 / 0.10.1 | MIT | Copyright (c) 2016 Software Mansion |  |
| expo-iap | 5.5.0 | MIT | Copyright (c) 2025 hyochan |  |
| expo-share-intent | 8.0.1 | MIT | Copyright (c) 2023 Evan Bacon | iOS only |
| expo-speech-recognition | 57.0.0 | MIT | Copyright (c) 2024 jamsch |  |
| whisper.rn | 0.7.4 | MIT | Copyright (c) 2023 Jhen-Jie Hong |  |
| react-native-audio-pcm-stream (@fugood) | 1.1.4 | MIT | Copyright (c) 2020 Qi Xi |  |
| @noble/ciphers / curves / hashes / ed25519 | 1.3.0 / 1.9.7 / 1.8.0 / 2.3.0 | MIT | Copyright (c) 2019-2022 Paul Miller |  |
| fflate | 0.8.2 | MIT | Copyright (c) 2023 Arjun Barrett |  |
| FormatJS intl polyfills (getcanonicallocales, locale, pluralrules) | 3.2.11 / 5.3.10 / 6.3.13 | MIT | Copyright (c) 2023 FormatJS |  |
| buffer | 6.0.3 | MIT | Copyright (c) Feross Aboukhadijeh, and other contributors. |  |
| pdf.js (web only) | 5.4.149 | Apache-2.0 | Copyright Mozilla Foundation, Apache License 2.0 | web only |
| Tauri (crate + CLI) | 2.x | MIT OR Apache-2.0 | Tauri Programme within The Commons Conservancy | desktop; run `cargo license` in `apps/desktop/src-tauri` at each desktop release to list Rust crates (tree not installed in this worktree) |
| Play Asset Delivery (`com.google.android.play:asset-delivery` 2.3.0) and Play Billing 9.1.0 | Android | Android SDK licence (Google) | Google | proprietary but redistributable in apps; the SDK terms already accepted by the developer account |
| Fonts: IBM Plex Sans (Regular/Medium/SemiBold), IBM Plex Mono (Regular/Medium) | Plex Sans 3.005, Plex Mono 2.005, from the official IBM/plex GitHub releases (`fonts/complete/ttf` + `woff2`) | SIL OFL 1.1 | IBM | Bundled in `apps/mobile/assets/fonts` (native, expo-font) and `apps/mobile/public/fonts` (web + desktop, `@font-face`, same origin only) with `LICENSE-OFL.txt` beside the files; attribution; may not be sold on their own |
| Icons: Lucide (14 vector paths) | lucide main, 6.9.2026, copied into `packages/ui/src/icons/paths.ts` | ISC | Lucide Contributors (portions Feather, Cole Bemis, MIT) | Keep the notice `packages/ui/src/icons/LICENSE-lucide.txt`; no other obligation |

## 4. JavaScript runtime dependencies (in the bundle)

From `pnpm licenses list --prod --json`. Only the packages that can end up in the JS bundle matter; Expo/Metro CLI transitives (chrome-launcher, xcode, terser, lightningcss, node-forge, caniuse-lite …) are build-time and never ship. Everything shipped is MIT except:

| Package | Licence | Attribution |
|---|---|---|
| intl-messageformat 11.2.14 | BSD-3-Clause | Copyright (c) 2019 FormatJS / OpenNext (Eric Ferraiuolo) |
| i18next 26.4.1, react-i18next 17.0.13, i18next-icu 2.4.4 | MIT | i18next / Locize |
| react 19.2.3, react-dom | MIT | Meta |

Full list with versions is generated into `NOTICE.json` (`components[].scope = "js"`). Regenerate at each release:

```
corepack pnpm licenses list --prod --json > /tmp/lic.json   # then run the NOTICE generator (to be written in scripts/, see §6)
```

## 5. Items that need care

| Item | Licence | Risk for a closed-source Pro app | Action |
|---|---|---|---|
| espeak-ng (Kokoro's default G2P) | GPL-3.0 | Linking it would obligate releasing the app source | Never link; use misaki (MIT) or Supertonic/Kitten per spec §11.4 |
| node-forge 1.4.0 (Expo CLI transitive) | BSD-3-Clause OR GPL-2.0 | None: dual licence, we elect BSD; build-time only | Record the election here; nothing ships |
| lightningcss 1.33.0 | MPL-2.0 | None: file-level copyleft, build tool, not shipped, not modified | none |
| caniuse-lite | CC-BY-4.0 | Build-time data only; not redistributed | none |
| Gemma 3 and older, Llama family, LFM, MRL models | see §2 | Use restrictions must be passed on; "Built with Llama" branding; revenue caps | Keep out of the default catalogue; if a user imports one, show the licence and require a tap |
| ShieldGemma for the family-safe classifier | Gemma Terms | Would force a terms-acceptance screen in onboarding | Prefer an Apache-2.0 classifier (spec §11.4 alternative) |
| Apple Foundation Models | Apple AUR | Prohibits medical/legal/financial autonomous outputs and "dependency or spiraling" | Route Work medical/legal personas to GGUF models only; family-safe stays on |

## 6. What the in-app Licences screen shows (S-settings › Licences)

One list, grouped Models / Engine / Libraries / Fonts, each row: name, version, licence (SPDX id), one-line attribution, "View licence" (opens bundled text), and for models the "Restrictions" line (none for Apache/MIT; the passed-through terms for anything else). Source of truth: `docs/legal/NOTICE.json`, copied into the app bundle at build time; the screen must not hard-code any entry. A small script (`scripts/gen-notice.mjs`, to be written by the shell stream) should merge `pnpm licenses list --prod --json` into the `js` scope of `NOTICE.json` so the JS list never drifts.

## 7. Sources

- Qwen3.5 model cards and LICENSE files: https://huggingface.co/Qwen/Qwen3.5-0.8B, https://huggingface.co/Qwen/Qwen3.5-9B/blob/main/LICENSE
- Phi-4-mini-instruct LICENSE (MIT): https://huggingface.co/microsoft/Phi-4-mini-instruct/blob/main/LICENSE
- multilingual-e5-large-instruct (MIT, model card metadata): https://huggingface.co/intfloat/multilingual-e5-large-instruct
- Whisper (MIT): https://github.com/openai/whisper/blob/main/LICENSE; whisper.cpp (MIT): https://github.com/ggml-org/whisper.cpp
- SQLCipher LICENSE.md (BSD-2-Clause, Zetetic LLC): https://github.com/sqlcipher/sqlcipher/blob/master/LICENSE.md
- llama.rn LICENSE (MIT, Jhen-Jie Hong): node_modules/llama.rn/LICENSE; wllama package.json `license: MIT`
- Apple Foundation Models Acceptable Use Requirements: https://developer.apple.com/apple-intelligence/acceptable-use-requirements-for-the-foundation-models-framework/
