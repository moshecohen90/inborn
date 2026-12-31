import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PurchaseProvider, RawPurchase, Store, StoreProduct } from "@inborn/core";

const phone = vi.hoisted(() => ({ OS: "ios" as "ios" | "android" }));
const shop = vi.hoisted(() => ({ calls: [] as string[], owned: [] as unknown[], answer: Promise.resolve() as Promise<void>, store: "app-store" as string | null }));
const disk = vi.hoisted(() => ({ sealed: null as Uint8Array | null }));

vi.mock("react-native", () => ({ Platform: phone }));
vi.mock("../src/licence/devFlags", () => ({ DEV_TIER: null, LAUNCH_AT: null }));
vi.mock("../src/licence/storage", () => ({
  cacheStorage: () => ({ load: async () => disk.sealed, save: async (b: Uint8Array) => void (disk.sealed = b), clear: async () => void (disk.sealed = null) }),
  randomNonce: () => new Uint8Array(24).fill(7),
  storageSecretHex: async () => "ab".repeat(32),
}));
vi.mock("../src/licence/verify", () => ({
  verifyProof: (raw: RawPurchase) => ({ ok: true, purchase: { store: shop.store, productId: raw.productId, tier: "pro", transactionId: raw.transactionId, originalTransactionId: raw.transactionId, purchasedAt: 1, revokedAt: null, familyShared: false, environment: "production", acknowledged: true, proof: raw.proof } }),
}));
vi.mock("../src/licence/provider", () => ({
  createStoreProvider: (): PurchaseProvider => ({
    store: shop.store as Store | null,
    connect: async () => {
      shop.calls.push("connect");
      await shop.answer;
    },
    disconnect: async () => undefined,
    products: async (): Promise<StoreProduct[]> => {
      shop.calls.push("products");
      return [{ id: "inborn.pro", displayPrice: "$19.99", currency: "USD", price: 19.99 }];
    },
    currentPurchases: async () => {
      shop.calls.push("owned");
      return shop.owned as RawPurchase[];
    },
    purchase: async () => undefined,
    restore: async () => void shop.calls.push("restore"),
    finish: async (raw) => void shop.calls.push(`finish ${raw.transactionId}`),
    onPurchase: () => () => undefined,
    onError: () => () => undefined,
  }),
}));

const BOUGHT = { productId: "inborn.pro", transactionId: "t1", state: "purchased", proof: { kind: "apple-jws", jws: "a.b.c" }, acknowledged: true };
const settle = () => new Promise((r) => setTimeout(r, 0));
/** A new run of the app: the module keeps one manager per process. */
const launch = async () => {
  vi.resetModules();
  shop.calls = [];
  return import("../src/licence/licence");
};

beforeEach(() => {
  phone.OS = "ios";
  Object.assign(shop, { owned: [], answer: Promise.resolve(), store: "app-store" });
  disk.sealed = null;
});

describe("on iPhone the App Store is asked by the Premium page and by Restore, never at start", () => {
  it("a start reads what this iPhone remembers and connects to nothing", async () => {
    shop.owned = [BOUGHT];
    await (await launch()).askStore();
    const app = await launch();
    const manager = await app.getLicence();
    await app.rekeyLicence();
    await settle();
    expect(manager.tier).toBe("pro");
    expect(shop.calls).toEqual([]);
  });

  it("after Delete everything too, until Restore is tapped", async () => {
    shop.owned = [BOUGHT];
    const app = await launch();
    await app.askStore();
    await app.wipeLicence();
    shop.calls = [];
    await app.rekeyLicence();
    const manager = await app.getLicence();
    expect(shop.calls).toEqual([]);
    expect(manager.tier).toBe("free");
    await manager.restore();
    expect(manager.tier).toBe("pro");
  });

  it("the Premium page loads prices, and finds and finishes what was approved while the app was closed", async () => {
    const app = await launch();
    const manager = await app.getLicence();
    shop.owned = [BOUGHT];
    await app.askStore();
    expect(manager.state).toMatchObject({ phase: "ready", storeReachable: true, entitlement: { tier: "pro" } });
    expect(manager.priceOf("inborn.pro").fromStore).toBe(true);
    expect(shop.calls).toContain("finish t1");
  });

  it("each opening of the page asks again, so a refund is noticed there; two at once share one question", async () => {
    shop.owned = [BOUGHT];
    const app = await launch();
    await app.askStore();
    shop.owned = [];
    shop.calls = [];
    await Promise.all([app.askStore(), app.askStore()]);
    expect(shop.calls.filter((c) => c === "owned")).toHaveLength(1);
    expect((await app.getLicence()).tier).toBe("free");
  });
});

it("Android asks at start, as before", async () => {
  phone.OS = "android";
  shop.store = "play";
  await (await launch()).getLicence();
  await settle();
  expect(shop.calls).toEqual(["connect", "owned", "products"]);
});

describe("readyForOffer: is there something to sell to this person", () => {
  it("asks the App Store, so whoever already bought is not shown the page", async () => {
    expect(await (await launch()).readyForOffer()).toBe(true);
    shop.owned = [BOUGHT];
    disk.sealed = null;
    expect(await (await launch()).readyForOffer()).toBe(false);
  });

  it("does not wait for a slow store: the page opens and shows it loading", async () => {
    shop.answer = new Promise(() => undefined);
    const app = await launch();
    vi.useFakeTimers();
    try {
      const ready = app.readyForOffer();
      await vi.advanceTimersByTimeAsync(1_500);
      expect(await ready).toBe(true);
      expect((await app.getLicence()).state).toMatchObject({ phase: "loading", storeReachable: null });
    } finally {
      vi.useRealTimers();
    }
  });

  it("is no where nothing is sold", async () => {
    shop.store = null;
    expect(await (await launch()).readyForOffer()).toBe(false);
    expect(shop.calls).toEqual([]);
  });
});

it("the Premium page is what asks on iPhone", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const screen = readFileSync(join(__dirname, "../src/screens/paywall/PaywallScreen.tsx"), "utf8");
  expect(screen).toContain('if (Platform.OS === "ios") void askStore();');
});
