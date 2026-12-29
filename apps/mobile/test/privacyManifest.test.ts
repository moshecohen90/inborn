import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const MOBILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string): string => readFileSync(path.join(MOBILE, p), "utf8");

/* Apple's "required reason" calls, by the category an app has to name in its privacy manifest. */
const CALLS: Record<string, RegExp> = {
  DiskSpace: /systemFreeSize|systemSize|volumeAvailableCapacity|volumeTotalCapacity|\bf?statv?fs\(/,
  FileTimestamp: /creationDate|modificationDate|ModificationDate|\bf?stat\(|getattrlist/,
  UserDefaults: /UserDefaults/,
  SystemBootTime: /systemUptime|mach_absolute_time/,
  ActiveKeyboards: /activeInputModes/,
};

it("every call of our Swift that Apple wants a reason for has one in the app's privacy manifest", () => {
  const files = readdirSync(path.join(MOBILE, "modules"), { recursive: true, encoding: "utf8" }).filter((f) => /^[^/]+\/ios\/[^/]+\.swift$/.test(f));
  const swift = files.map((f) => read(`modules/${f}`)).join("\n");
  const manifest = /privacyManifests: \{[\s\S]*?\n {4}\}/.exec(read("app.config.ts"))?.[0] ?? "";
  const used = Object.keys(CALLS).filter((c) => CALLS[c]!.test(swift));
  expect(used).toContain("DiskSpace");
  for (const category of used) expect(manifest, category).toContain(`NSPrivacyAccessedAPICategory${category}"`);
});
