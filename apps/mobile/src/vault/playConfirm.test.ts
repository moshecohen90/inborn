import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BUNDLED_MANIFEST, type CatalogModel } from "@inborn/core";

/*
 * Play's confirmation dialog approves every pack waiting for it, not only the one the app asked about
 * (AssetPackManager.showConfirmationDialog). The founder's 1.94 GB came through a dialog the app opened.
 */
const WAITING_FOR_WIFI = 7;
const REQUIRES_USER_CONFIRMATION = 9;
const calls: string[] = [];
const states = new Map<string, number>();

vi.mock("expo-file-system", () => {
  class F {
    uri = "";
    exists = false;
  }
  return { File: F, Directory: F, Paths: { document: { uri: "file:///doc" } } };
});
vi.mock("./paths", () => ({ modelFile: (name: string) => ({ uri: `file:///vault/${name}`, exists: false }), safeDelete: () => undefined, vaultDir: () => ({ uri: "file:///vault/" }) }));
vi.mock("../../modules/asset-packs", () => ({
  AssetPackStatus: { PENDING: 1, DOWNLOADING: 2, TRANSFERRING: 3, COMPLETED: 4, FAILED: 5, CANCELED: 6, WAITING_FOR_WIFI, NOT_INSTALLED: 8, REQUIRES_USER_CONFIRMATION },
  AssetPackErrorCode: {},
  isApkPack: () => false,
  copyApkAsset: async () => 0,
  hasAssetPacks: () => true,
  getPackPath: () => null,
  linkInto: () => null,
  addPackListener: () => ({ remove: () => undefined }),
  fetchPack: async (name: string) => {
    calls.push(`fetch ${name}`);
    return { name, status: REQUIRES_USER_CONFIRMATION, errorCode: 0, bytesDownloaded: 0, totalBytes: 1 };
  },
  getPackState: async (name: string) => ({ name, status: states.get(name) ?? 8, errorCode: 0, bytesDownloaded: 0, totalBytes: 1 }),
  cancelPack: (name: string) => void calls.push(`cancel ${name}`),
  removePack: async () => undefined,
  showPackConfirmation: async () => {
    calls.push("dialog");
    return 0;
  },
}));

const { PlayDelivery } = await import("./playDelivery");
const writer = BUNDLED_MANIFEST.models.find((m) => m.id === "writer") as CatalogModel;
const packs = BUNDLED_MANIFEST.models.flatMap((m) => m.delivery.flatMap((d) => (d.kind === "play-asset-pack" ? [d.pack] : [])));

beforeEach(() => {
  calls.length = 0;
  states.clear();
});

describe("PlayDelivery · Play's dialog approves only what the user tapped", () => {
  it("cancels every other pack waiting for the dialog before it opens", async () => {
    states.set("inborn_model_parakeet", WAITING_FOR_WIFI).set("inborn_model_whisper_small", REQUIRES_USER_CONFIRMATION).set("inborn_model_writer", REQUIRES_USER_CONFIRMATION);
    await expect(new PlayDelivery(packs).deliver(writer, () => undefined)).rejects.toThrow("canceled");
    const dialog = calls.indexOf("dialog");
    expect(dialog).toBeGreaterThan(-1);
    expect(calls.slice(0, dialog)).toEqual(expect.arrayContaining(["cancel inborn_model_parakeet", "cancel inborn_model_whisper_small"]));
    expect(calls).not.toContain("cancel inborn_model_writer");
  });

  it("a request without a tap withdraws itself when Play wants a real download, and never opens the dialog", async () => {
    await expect(new PlayDelivery(packs).deliver(writer, () => undefined, { silent: true })).rejects.toThrow("canceled");
    expect(calls).toEqual(["fetch inborn_model_writer", "cancel inborn_model_writer"]);
  });

  it("holds a model only when Play reports every pack COMPLETED", async () => {
    const d = new PlayDelivery(packs);
    expect(await d.heldOnDevice(writer)).toBe(false);
    states.set("inborn_model_writer", 4);
    expect(await d.heldOnDevice(writer)).toBe(true);
    states.set("inborn_model_writer", WAITING_FOR_WIFI);
    expect(await d.heldOnDevice(writer)).toBe(false);
  });

  it("leaves a pack Play is already downloading alone: the dialog cannot approve it", async () => {
    states.set("inborn_model_parakeet", 2);
    await expect(new PlayDelivery(packs).deliver(writer, () => undefined)).rejects.toThrow("canceled");
    expect(calls).not.toContain("cancel inborn_model_parakeet");
  });
});

/* A UserTap is minted only in a screen's or a component's tap handler; a service, a boot path or a timer has none to give. */
describe("S02 guard · where a download may start", () => {
  const src = join(__dirname, "..");
  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [join(dir, n)] : []));

  it("only screens and components mint a user tap", () => {
    const minting = files(src)
      .filter((f) => /\buserTap\(/.test(readFileSync(f, "utf8")))
      .map((f) => relative(src, f));
    expect(minting.filter((f) => !/^(screens|components)\//.test(f) && f !== "vault/intent.ts")).toEqual([]);
  });

  it("the vault delivers without a tap only behind Play's COMPLETED, and silently", () => {
    const store = readFileSync(join(src, "vault/store.ts"), "utf8");
    const untapped = [...store.matchAll(/^.*this\.deliverModel\(.*$/gm)].map((m) => m[0].trim()).filter((c) => !/silent: false|silent \}\)/.test(c));
    expect(untapped).toEqual(["if (await this.delivery.heldOnDevice?.(model).catch(() => false)) void this.deliverModel(model.id, { withPhotos: false, silent: true });"]);
  });
});
