#!/usr/bin/env node
/**
 * The iPhone and iPad simulator app for the store pictures (models in INBORN_MODELS_DIR, default <repo>/.models):
 *   node design/store/build.mjs   → apps/mobile/ios/build/qa-sim/Build/Products/Release-iphonesimulator/Inborndev.app
 * Release, so it carries its own JS bundle and no developer overlay. Android's builds come from .github/workflows/walk.yml.
 */
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "../..");
const MOBILE = join(ROOT, "apps/mobile");
const MODELS = process.env.INBORN_MODELS_DIR || join(ROOT, ".models");
const pnpm = ["pnpm@10.34.5"];
const run = (cmd, args, env = {}, cwd = MOBILE) => execFileSync(cmd, args, { stdio: "inherit", cwd, env: { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: "0", CI: "1", EXPO_NO_TELEMETRY: "1", ...env } });
const prebuild = (platform, env) => run("corepack", [...pnpm, "exec", "expo", "prebuild", "-p", platform, "--no-install", "--clean"], env);

/* 12 GB is an iPhone 17 Pro Max; a simulator would report the computer's memory. */
const env = { APP_VARIANT: "development", EXPO_PUBLIC_QA: "1", EXPO_PUBLIC_DEV_RAM_GB: "12", INBORN_IOS_SHARE_EXT: "0", INBORN_MODELS_DIR: MODELS };
prebuild("ios", env);
run("pod", ["install"], env, join(MOBILE, "ios"));
run("xcodebuild", ["-workspace", "ios/Inborndev.xcworkspace", "-scheme", "Inborndev", "-configuration", "Release", "-sdk", "iphonesimulator", "-destination", "generic/platform=iOS Simulator", "-derivedDataPath", "ios/build/qa-sim", "ARCHS=arm64", "ONLY_ACTIVE_ARCH=YES", "build"], env);
