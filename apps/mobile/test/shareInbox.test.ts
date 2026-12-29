import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { beforeEach, expect, it, vi } from "vitest";

const inbox = vi.hoisted(() => ({ release: vi.fn(async () => undefined), clear: vi.fn(async () => undefined), here: true }));
vi.mock("expo", () => ({ requireOptionalNativeModule: (name: string) => (name === "ShareInbox" && inbox.here ? inbox : null) }));

const load = createRequire(import.meta.url);
const { withReason } = load("../plugins/withAppGroupReason.js") as { withReason: (manifest: string) => string };
const shareIntent = load("expo-share-intent/plugin/build/ios/writeIosShareExtensionFiles.js") as {
  getPrivacyInfoContent: () => string;
  getPrivacyInfoFilePath: (root: string, options: object) => string;
};
const read = (path: string) => readFileSync(join(__dirname, "..", path), "utf8");

beforeEach(() => {
  vi.resetModules();
  inbox.release.mockClear();
  inbox.clear.mockClear();
  inbox.here = true;
});

it("iOS deletes the share extension's copy when asked, and all of them for the wipe", async () => {
  const { clearShareInbox, hasShareTarget, releaseShared } = await import("../modules/share-target");
  await releaseShared("file:///group/one.m4a");
  expect(inbox.release).toHaveBeenCalledWith("file:///group/one.m4a");
  await clearShareInbox();
  expect(inbox.clear).toHaveBeenCalledOnce();
  expect(hasShareTarget(), "saving a copy to the device is Android's").toBe(false);
});

it("a platform without the extension has nothing to delete", async () => {
  inbox.here = false;
  const { clearShareInbox, releaseShared } = await import("../modules/share-target");
  await expect(releaseShared("content://sender/1")).resolves.toBeUndefined();
  await expect(clearShareInbox()).resolves.toBeUndefined();
});

it("the clean-up at launch goes by when a copy arrived, never by the age of its original", () => {
  const swift = read("modules/share-target/ios/ShareInbox.swift");
  expect(swift).toContain("attributeModificationDate");
  expect(swift).not.toMatch(/creationDate|contentModificationDate/);
});

it("the extension's privacy manifest, as the library writes it, gets the App Group reason beside its own", () => {
  const manifest = withReason(shareIntent.getPrivacyInfoContent());
  const reasons = /NSPrivacyAccessedAPICategoryUserDefaults<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(manifest)?.[1] ?? "";
  expect([...reasons.matchAll(/<string>(.*?)<\/string>/g)].map((m) => m[1])).toEqual(["CA92.1", "1C8F.1"]);
  expect(withReason(manifest), "a second prebuild changes nothing").toBe(manifest);
  expect(() => withReason("<plist></plist>")).toThrow(/withAppGroupReason/);
});

it("the app declares the App Group reason too, and the plugin is given the extension the library builds", () => {
  const config = read("app.config.ts");
  expect(config).toMatch(/privacyManifests:[\s\S]*UserDefaults.*"1C8F\.1"/);
  expect(config).toContain("iosShareExtensionName: SHARE_EXTENSION");
  expect(config).toContain('["./plugins/withAppGroupReason", { extension: SHARE_EXTENSION }]');
  const name = /const SHARE_EXTENSION = "(.+)"/.exec(config)?.[1] ?? "";
  expect(shareIntent.getPrivacyInfoFilePath("ios", { iosShareExtensionName: name })).toBe(`ios/${name.replace(/[^a-zA-Z0-9]/g, "")}/PrivacyInfo.xcprivacy`);
});
