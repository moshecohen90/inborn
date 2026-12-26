import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const kotlin = (path: string) => readFileSync(join(__dirname, "../modules", path), "utf8");
const readAloud = kotlin("read-aloud/android/src/main/java/com/inbornapp/readaloud/ReadAloudModule.kt");
const assetPacks = kotlin("asset-packs/android/src/main/java/com/inbornapp/assetpacks/AssetPacksModule.kt");

const between = (text: string, from: string, to: string): string => {
  const start = text.indexOf(from);
  expect(start, from).toBeGreaterThan(-1);
  const end = text.indexOf(to, start);
  expect(end, to).toBeGreaterThan(start);
  return text.slice(start, end);
};

it("read-aloud gives text only to a voice that is on the device", () => {
  const offline = between(readAloud, "private fun offlineVoices", "private fun release");
  expect(offline).toContain("!v.isNetworkConnectionRequired");
  expect(offline).toContain("KEY_FEATURE_NOT_INSTALLED");
  expect(between(readAloud, '"probe"', '"speak"')).toContain('"available" to voices.isNotEmpty()');
  const speak = between(readAloud, '"speak"', '"stop"');
  expect(speak.indexOf("ERR_TTS_VOICE")).toBeGreaterThan(-1);
  expect(speak.indexOf("ERR_TTS_VOICE")).toBeLessThan(speak.indexOf("t.speak("));
  expect(speak, "a language alone lets the engine pick an online voice").not.toContain("t.language =");
});

it("a model is adopted on its own thread, and a copy is whole or absent", () => {
  expect(between(assetPacks, 'AsyncFunction("adoptInto")', '"fetch"')).toContain("thread(");
  const adopt = between(assetPacks, "private fun adopt(", "private fun isBrokenLink");
  expect(adopt).toContain("src.copyTo(part");
  expect(adopt).toContain("part.renameTo(dest)");
});
