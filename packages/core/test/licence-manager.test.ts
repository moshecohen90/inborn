import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyAppleJws } from "../src/licence/apple";
import { verifyLicenceKey, signLicenceKey, licencePublicKeyFromPrivate } from "../src/licence/licenceKey";
import { LicenceManager, STORE_UNREACHABLE, type CacheStorage, type PurchaseFailure, type PurchaseProvider, type RawPurchase, type StoreProduct } from "../src/licence/manager";
import { PRODUCTS, type ProductId, type Store } from "../src/licence/types";
import { NOW, chain, makeJws, transactionPayload } from "./licence-fixtures";

const DAY = 86_400_000;
const SECRET = "ef".repeat(32);

const ON_SALE: StoreProduct[] = Object.values(PRODUCTS).map((id) => ({ id, displayPrice: "$19.99", currency: "USD", price: 19.99 }));

class FakeProvider implements PurchaseProvider {
  reachable = true;
  owned: RawPurchase[] = [];
  listed: StoreProduct[] = [];
  finished: string[] = [];
  purchaseCalls: ProductId[] = [];
  restoreCalls = 0;
  private purchaseCbs = new Set<(p: RawPurchase) => void>();
  private errorCbs = new Set<(e: PurchaseFailure) => void>();
  constructor(readonly store: Store | null = "app-store") {}
  async connect() {
    if (!this.reachable) throw Object.assign(new Error("no store"), { code: "network" });
  }
  async disconnect() {}
  async products() {
    if (!this.reachable) throw new Error("no store");
    return this.listed;
  }
  async currentPurchases() {
    if (!this.reachable) throw new Error("no store");
    return this.owned;
  }
  async purchase(id: ProductId) {
    this.purchaseCalls.push(id);
  }
  async restore() {
    this.restoreCalls++;
    if (!this.reachable) throw Object.assign(new Error("offline"), { code: "network" });
  }
  async finish(p: RawPurchase) {
    this.finished.push(p.transactionId);
  }
  onPurchase(cb: (p: RawPurchase) => void) {
    this.purchaseCbs.add(cb);
    return () => this.purchaseCbs.delete(cb);
  }
  onError(cb: (e: PurchaseFailure) => void) {
    this.errorCbs.add(cb);
    return () => this.errorCbs.delete(cb);
  }
  emit(p: RawPurchase) {
    for (const cb of this.purchaseCbs) cb(p);
  }
  fail(e: PurchaseFailure) {
    for (const cb of this.errorCbs) cb(e);
  }
  codeScreens = 0;
  codeScreenError: Error | null = null;
  openCodeRedemption? = async () => {
    this.codeScreens++;
    if (this.codeScreenError) throw this.codeScreenError;
  };
  async redeemLicenceKey(key: string): Promise<RawPurchase> {
    return { productId: "?", transactionId: "?", state: "purchased", proof: { kind: "licence-key", key, deviceId: "dev-1" }, acknowledged: true };
  }
}

class MemoryCache implements CacheStorage {
  bytes: Uint8Array | null = null;
  saves = 0;
  async load() {
    return this.bytes;
  }
  async save(b: Uint8Array) {
    this.bytes = b;
    this.saves++;
  }
  async clear() {
    this.bytes = null;
  }
}

const raw = (over: Partial<RawPurchase> = {}, payload: Record<string, unknown> = {}): RawPurchase => ({
  productId: "inborn.pro",
  transactionId: "2000000123456789",
  state: "purchased",
  proof: { kind: "apple-jws", jws: makeJws({ payload: transactionPayload(payload) }) },
  acknowledged: true,
  ...over,
});

function build(provider: FakeProvider, cache = new MemoryCache(), now = () => NOW, launchAt: number | null = null) {
  const logs: string[] = [];
  const verify = (r: RawPurchase) => (r.proof?.kind === "apple-jws" ? verifyAppleJws(r.proof.jws, { extraRoots: [chain.root], now: now() }) : r.proof?.kind === "licence-key" ? verifyLicenceKey(r.proof.key, { deviceId: r.proof.deviceId, publicKeyHex: PUB, now: now() }) : ({ ok: false, reason: "malformed" } as const));
  const manager = new LicenceManager({ provider, cache, storageSecretHex: SECRET, randomNonce: () => new Uint8Array(randomBytes(24)), verify, now, launchAt, log: (m) => logs.push(m) });
  return { manager, logs, cache };
}

const PRIV = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
const PUB = licencePublicKeyFromPrivate(PRIV);
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("LicenceManager (spec §12.4, §8.7 states, §10.7 #48–#52)", () => {
  it("boots Free, asks the store, verifies what is owned, finishes it, caches it and loads prices", async () => {
    const provider = new FakeProvider();
    provider.owned = [raw()];
    provider.listed = [
      { id: "inborn.pro", displayPrice: "19,99 €", currency: "EUR", price: 19.99, familyShareable: true },
      { id: "inborn.work", displayPrice: "69,99 €", currency: "EUR", price: 69.99 },
      { id: "com.other", displayPrice: "1", currency: "EUR", price: 1 },
    ];
    const { manager, cache } = build(provider);
    const states: string[] = [];
    manager.subscribe(() => states.push(`${manager.state.phase}:${manager.tier}`));
    await manager.start();
    expect(manager.tier).toBe("pro");
    expect(manager.state).toMatchObject({ phase: "ready", storeReachable: true, familyShareable: true, entitlement: { tier: "pro", fromCache: false } });
    expect(manager.can("fullRecordings")).toBe(true);
    expect(provider.finished).toEqual(["2000000123456789"]);
    expect(cache.saves).toBe(1);
    expect(manager.priceOf(PRODUCTS.pro)).toMatchObject({ display: "19,99 €", fromStore: true });
    expect(manager.priceOf(PRODUCTS.workUpgrade)).toMatchObject({ display: "$49.99", fromStore: false });
    expect(manager.offers().map((o) => o.productId)).toEqual([]);
    expect(states[0]).toBe("loading:free");
    expect(states.at(-1)).toBe("ready:pro");
    await manager.start();
    expect(cache.saves).toBe(1);
  });

  it("works from the sealed cache for good when the store is unreachable", async () => {
    const provider = new FakeProvider();
    provider.owned = [raw()];
    const cache = new MemoryCache();
    await build(provider, cache).manager.start();

    provider.reachable = false;
    const offline = build(provider, cache, () => NOW + 3 * DAY);
    await offline.manager.start();
    expect(offline.manager.state).toMatchObject({ storeReachable: false, entitlement: { tier: "pro", fromCache: true } });
    expect(offline.manager.priceOf(PRODUCTS.pro).fromStore).toBe(false);

    const late = build(provider, cache, () => NOW + 3_650 * DAY);
    await late.manager.start();
    expect(late.manager.state.entitlement).toMatchObject({ tier: "pro", fromCache: true });
    expect(late.manager.offers()).toEqual([]);

    provider.reachable = true;
    await late.manager.refresh();
    expect(late.manager.state.entitlement).toMatchObject({ tier: "pro", fromCache: false });
  });

  it("the cache alone is enough: Premium stands before any store was asked", async () => {
    const provider = new FakeProvider();
    provider.owned = [raw()];
    const cache = new MemoryCache();
    await build(provider, cache).manager.start();
    const asked: string[] = [];
    provider.connect = async () => void asked.push("connect");
    const { manager } = build(provider, cache, () => NOW + 400 * DAY);
    await manager.open();
    expect(manager.tier).toBe("pro");
    expect(asked).toEqual([]);
  });

  it("'nothing bought' without prices is Play without a connection, not a refund; with prices it is one", async () => {
    const provider = new FakeProvider("play");
    provider.owned = [raw()];
    provider.listed = ON_SALE;
    const cache = new MemoryCache();
    /* The Apple fixture stands in for a Play proof: only its store matters here. */
    const verify = (r: RawPurchase) => {
      const v = verifyAppleJws((r.proof as { jws: string }).jws, { extraRoots: [chain.root], now: NOW });
      return v.ok ? { ok: true as const, purchase: { ...v.purchase, store: "play" as const } } : v;
    };
    const manager = new LicenceManager({ provider, cache, storageSecretHex: SECRET, randomNonce: () => new Uint8Array(randomBytes(24)), verify, now: () => NOW });
    await manager.start();
    expect(manager.tier).toBe("pro");

    provider.owned = [];
    provider.listed = [{ id: "inborn.pro", displayPrice: "", currency: "", price: null }];
    await manager.refresh();
    expect(manager.state).toMatchObject({ storeReachable: false, entitlement: { tier: "pro", fromCache: true } });
    await manager.restore();
    expect(manager.state.restore).toEqual({ kind: "failed", code: STORE_UNREACHABLE });
    expect(manager.tier).toBe("pro");

    provider.listed = ON_SALE;
    await manager.refresh();
    expect(manager.state).toMatchObject({ storeReachable: true, entitlement: { tier: "free", purchase: null, fromCache: false } });
  });

  it("a licence key taken off this computer is gone at once: its file is the store, and it names no prices", async () => {
    const provider = new FakeProvider("licence-key");
    const key = signLicenceKey({ v: 1, id: "ORDER-8", sku: "inborn.pro", seats: 1, issuedAt: NOW - DAY }, PRIV);
    provider.owned = [await provider.redeemLicenceKey(key)];
    const { manager } = build(provider);
    await manager.start();
    expect(manager.tier).toBe("pro");
    provider.owned = [];
    await manager.refresh();
    expect(manager.tier).toBe("free");
  });

  it("a cache written under another device's secret is ignored", async () => {
    const provider = new FakeProvider();
    provider.owned = [raw()];
    const cache = new MemoryCache();
    await build(provider, cache).manager.start();
    provider.reachable = false;
    const logs: string[] = [];
    const m = new LicenceManager({ provider, cache, storageSecretHex: "01".repeat(32), randomNonce: () => new Uint8Array(24), verify: () => ({ ok: false, reason: "malformed" }), now: () => NOW, log: (x) => logs.push(x) });
    await m.start();
    expect(m.tier).toBe("free");
    expect(logs.some((l) => l.includes("unreadable"))).toBe(true);
  });

  it("purchase flow: purchasing → done on a verified event; the store handle is finished; a refused proof fails", async () => {
    const provider = new FakeProvider();
    provider.listed = ON_SALE;
    const { manager } = build(provider);
    await manager.start();
    expect(manager.tier).toBe("free");
    await manager.buy(PRODUCTS.pro);
    expect(provider.purchaseCalls).toEqual([PRODUCTS.pro]);
    expect(manager.state.purchase).toEqual({ kind: "purchasing", productId: PRODUCTS.pro });
    await manager.buy(PRODUCTS.work);
    expect(provider.purchaseCalls).toHaveLength(1);
    provider.owned = [raw()];
    provider.emit(raw());
    await flush();
    expect(manager.state.purchase).toEqual({ kind: "done", productId: PRODUCTS.pro });
    expect(manager.tier).toBe("pro");
    expect(provider.finished).toEqual(["2000000123456789"]);
    expect(manager.offers()).toEqual([]);
    manager.acknowledgePurchaseUi();
    expect(manager.state.purchase.kind).toBe("idle");

    await manager.buy(PRODUCTS.workUpgrade);
    provider.emit(raw({ productId: "inborn.work.upgrade", transactionId: "bad" }, { productId: "inborn.work.upgrade", bundleId: "com.example.evil" }));
    await flush();
    expect(manager.state.purchase).toEqual({ kind: "failed", productId: PRODUCTS.workUpgrade, code: "verification-failed" });
    expect(manager.state.rejected).toEqual(["wrong-app"]);
    expect(manager.tier).toBe("pro");
  });

  it("pending (Ask to Buy), cancellation and store errors map to the paywall states", async () => {
    const provider = new FakeProvider();
    provider.listed = ON_SALE;
    const { manager } = build(provider);
    await manager.start();
    await manager.buy(PRODUCTS.pro);
    provider.emit({ productId: "inborn.pro", transactionId: "p", state: "pending", proof: null, acknowledged: false });
    await flush();
    expect(manager.state.purchase).toEqual({ kind: "pending", productId: PRODUCTS.pro });
    provider.fail({ code: "user-cancelled", message: "cancelled" });
    expect(manager.state.purchase).toEqual({ kind: "idle" });
    await manager.buy(PRODUCTS.pro);
    provider.fail({ code: "network", message: "offline", productId: "inborn.pro" });
    expect(manager.state.purchase).toEqual({ kind: "failed", productId: PRODUCTS.pro, code: "network" });
    provider.fail({ code: "network", message: "stray error without product" });
    expect(manager.state.purchase.kind).toBe("failed");
    /* A purchase that completes on the next launch (§10.7 #52) is picked up by refresh. */
    provider.owned = [raw()];
    await manager.refresh();
    expect(manager.tier).toBe("pro");
  });

  it("backing out at the store is no failure, however the store says it", async () => {
    const provider = new FakeProvider();
    provider.listed = ON_SALE;
    const { manager } = build(provider);
    await manager.start();
    provider.purchase = async () => {
      provider.fail({ code: "user-cancelled", message: "cancelled", productId: PRODUCTS.pro });
      throw Object.assign(new Error("cancelled"), { code: "user-cancelled" });
    };
    await manager.buy(PRODUCTS.pro);
    expect(manager.state.purchase).toEqual({ kind: "idle" });
    provider.purchase = async () => {
      throw Object.assign(new Error("declined"), { code: "purchase-error" });
    };
    await manager.buy(PRODUCTS.pro);
    expect(manager.state.purchase).toEqual({ kind: "failed", productId: PRODUCTS.pro, code: "purchase-error" });
  });

  it("hands over a page to show before a slow store has answered, and takes the answer when it comes", async () => {
    const provider = new FakeProvider();
    let answer = () => {};
    const slow = new Promise<void>((r) => (answer = r));
    provider.connect = () => slow;
    provider.owned = [raw()];
    const { manager } = build(provider);
    await manager.open();
    const started = manager.start();
    expect(manager.offers().map((o) => o.productId)).toEqual([PRODUCTS.pro]);
    expect(manager.state).toMatchObject({ phase: "loading", storeReachable: null });
    answer();
    await started;
    expect(manager.state.phase).toBe("ready");
    expect(manager.tier).toBe("pro");
  });

  it("a payment somebody else approves later is waiting, however the store says it", async () => {
    const provider = new FakeProvider();
    provider.listed = ON_SALE;
    const { manager } = build(provider);
    await manager.start();
    provider.purchase = async () => {
      provider.fail({ code: "deferred-payment", message: "ask to buy", productId: PRODUCTS.pro });
      throw Object.assign(new Error("ask to buy"), { code: "deferred-payment" });
    };
    await manager.buy(PRODUCTS.pro);
    expect(manager.state.purchase).toEqual({ kind: "pending", productId: PRODUCTS.pro });
  });

  it("a payment that was declined opens buying again at the next look at the store; one still waiting stays waiting", async () => {
    const provider = new FakeProvider("play");
    provider.listed = ON_SALE;
    const { manager } = build(provider);
    await manager.start();
    await manager.buy(PRODUCTS.pro);
    const waiting: RawPurchase = { productId: PRODUCTS.pro, transactionId: "p", state: "pending", proof: null, acknowledged: false };
    provider.emit(waiting);
    await flush();
    provider.owned = [waiting];
    await manager.refresh();
    expect(manager.state.purchase).toEqual({ kind: "pending", productId: PRODUCTS.pro });
    provider.reachable = false;
    provider.owned = [];
    await manager.refresh();
    expect(manager.state.purchase).toEqual({ kind: "pending", productId: PRODUCTS.pro });
    provider.reachable = true;
    await manager.refresh();
    expect(manager.state.purchase).toEqual({ kind: "idle" });
  });

  it("restore re-reads the store; offline it reports failure and keeps the cached tier", async () => {
    const provider = new FakeProvider();
    const { manager } = build(provider);
    await manager.start();
    provider.owned = [raw({}, { inAppOwnershipType: "FAMILY_SHARED" })];
    await manager.restore();
    expect(provider.restoreCalls).toBe(1);
    expect(manager.state.restore).toEqual({ kind: "done", found: 1 });
    expect(manager.state.entitlement.purchase?.familyShared).toBe(true);
    provider.reachable = false;
    await manager.restore();
    expect(manager.state.restore).toEqual({ kind: "failed", code: "network" });
    expect(manager.tier).toBe("pro");
  });

  it("restore without a connection: Play answers from its cache with no purchase and no price, which is not 'nothing bought'", async () => {
    const provider = new FakeProvider("play");
    provider.listed = [{ id: "inborn.pro", displayPrice: "", currency: "", price: null }];
    const { manager } = build(provider);
    await manager.start();
    await manager.restore();
    expect(manager.state.storeReachable).toBe(true);
    expect(manager.state.restore).toEqual({ kind: "failed", code: STORE_UNREACHABLE });
    provider.listed = [{ id: "inborn.pro", displayPrice: "$19.99", currency: "USD", price: 19.99 }];
    await manager.restore();
    expect(manager.state.restore).toEqual({ kind: "done", found: 0 });
  });

  it("revocation locks features; a later refund appears through the store answer", async () => {
    const provider = new FakeProvider();
    provider.owned = [raw()];
    const { manager } = build(provider);
    await manager.start();
    expect(manager.tier).toBe("pro");
    provider.owned = [raw({}, { revocationDate: NOW - 1000 })];
    await manager.refresh();
    expect(manager.tier).toBe("free");
    expect(manager.state.entitlement.purchase).toBeNull();
  });

  it("wipe clears the sealed cache and the tier; restore brings the purchase back", async () => {
    const provider = new FakeProvider();
    provider.owned = [raw()];
    const { manager, cache } = build(provider);
    await manager.start();
    await manager.wipe();
    expect(cache.bytes).toBeNull();
    expect(manager.tier).toBe("free");
    /* Nobody is sold what they own while the store has not been asked again. */
    expect(manager.state).toMatchObject({ storeReachable: null, prices: {} });
    await manager.restore();
    expect(manager.tier).toBe("pro");
    expect(cache.bytes).not.toBeNull();
  });

  /* F419: Delete everything deletes the database key the cache key comes from; a cache sealed after it must open under the new one. */
  it("after a wipe and a new storage secret, the restored purchase is cached under the new secret", async () => {
    const provider = new FakeProvider();
    provider.owned = [raw()];
    const { manager, cache } = build(provider);
    await manager.start();
    await manager.wipe();
    const fresh = "0a".repeat(32);
    manager.rekey(fresh);
    await manager.restore();
    expect(cache.bytes).not.toBeNull();
    const offline = new FakeProvider();
    offline.reachable = false;
    const logs: string[] = [];
    const next = new LicenceManager({ provider: offline, cache, storageSecretHex: fresh, randomNonce: () => new Uint8Array(randomBytes(24)), verify: (r) => (r.proof?.kind === "apple-jws" ? verifyAppleJws(r.proof.jws, { extraRoots: [chain.root], now: NOW }) : ({ ok: false, reason: "malformed" } as const)), now: () => NOW, launchAt: null, log: (m) => logs.push(m) });
    await next.start();
    expect(logs).not.toContain("licence cache unreadable; ignoring it");
    expect(next.tier).toBe("pro");
  });

  it("desktop: a licence key is verified offline, cached, and counts as this store's purchase", async () => {
    const provider = new FakeProvider("licence-key");
    const { manager } = build(provider);
    await manager.start();
    const bad = await manager.redeem("INBORN-nope");
    expect(bad).toEqual({ ok: false, reason: "malformed" });
    expect(manager.state.rejected).toEqual(["malformed"]);
    const key = signLicenceKey({ v: 1, id: "ORDER-7", sku: "inborn.work", seats: 1, issuedAt: NOW - DAY }, PRIV);
    const good = await manager.redeem(key);
    expect(good.ok).toBe(true);
    expect(manager.tier).toBe("pro");
    expect(manager.state.purchase).toEqual({ kind: "done", productId: PRODUCTS.work });
    expect(manager.offers()).toEqual([]);
    const noStore = build(new FakeProvider(null));
    await noStore.manager.start();
    expect(noStore.manager.state.storeReachable).toBe(false);
    expect(await noStore.manager.redeem(key)).toEqual({ ok: false, reason: "wrong-environment" });
  });

  /* F306. The store owns the code, not us: the button only opens the store screen, and the unlock arrives as a purchase. */
  it("the store code screen opens, then the manager re-reads what the account owns", async () => {
    const provider = new FakeProvider();
    const { manager } = build(provider);
    await manager.start();
    expect(manager.canRedeemStoreCode()).toBe(true);
    expect(manager.tier).toBe("free");
    provider.owned = [raw()];
    await manager.redeemStoreCode();
    expect(provider.codeScreens).toBe(1);
    expect(manager.state.code).toEqual({ kind: "idle" });
    expect(manager.tier).toBe("pro");
  });

  it("a store with no code screen offers nothing, and a screen that will not open says so instead of pretending", async () => {
    const none = new FakeProvider("licence-key");
    none.openCodeRedemption = undefined;
    const bare = build(none);
    await bare.manager.start();
    expect(bare.manager.canRedeemStoreCode()).toBe(false);
    await bare.manager.redeemStoreCode();
    expect(bare.manager.state.code).toEqual({ kind: "idle" });

    const provider = new FakeProvider();
    provider.codeScreenError = Object.assign(new Error("no such flow"), { code: "not-supported" });
    const { manager } = build(provider);
    await manager.start();
    await manager.redeemStoreCode();
    expect(manager.state.code).toEqual({ kind: "failed", code: "not-supported" });
    expect(manager.tier).toBe("free");
    manager.acknowledgePurchaseUi();
    expect(manager.state.code).toEqual({ kind: "idle" });
  });

  it("the launch SKU is offered only inside the window and only when the store lists it", async () => {
    const provider = new FakeProvider();
    provider.listed = [{ id: "inborn.pro", displayPrice: "$19.99", currency: "USD", price: 19.99 }, { id: "inborn.work", displayPrice: "$69.99", currency: "USD", price: 69.99 }];
    const withoutLaunch = build(provider, new MemoryCache(), () => NOW, NOW - DAY);
    await withoutLaunch.manager.start();
    expect(withoutLaunch.manager.offers()[0]?.productId).toBe(PRODUCTS.pro);
    provider.listed.push({ id: "inborn.pro.launch", displayPrice: "$14.99", currency: "USD", price: 14.99 });
    const withLaunch = build(provider, new MemoryCache(), () => NOW, NOW - DAY);
    await withLaunch.manager.start();
    expect(withLaunch.manager.offers()[0]).toEqual({ productId: PRODUCTS.proLaunch, tier: "pro", variant: "launch", endsAt: NOW + 29 * DAY });
  });

  it("a product the store lists without a price is not on sale: the next one is offered, or the list price is shown", async () => {
    const unsold = (id: string) => ({ id, displayPrice: "", currency: "", price: null });
    const provider = new FakeProvider("play");
    provider.listed = [unsold("inborn.pro.launch"), { id: "inborn.pro", displayPrice: "19,99 €", currency: "EUR", price: 19.99 }];
    const { manager } = build(provider, new MemoryCache(), () => NOW, NOW - DAY);
    await manager.start();
    expect(manager.offers()[0]?.productId).toBe(PRODUCTS.pro);
    expect(manager.priceOf(PRODUCTS.pro)).toMatchObject({ display: "19,99 €", fromStore: true });

    provider.listed = [unsold("inborn.pro.launch"), unsold("inborn.pro")];
    const none = build(provider, new MemoryCache(), () => NOW, NOW - DAY);
    await none.manager.start();
    expect(none.manager.offers()[0]?.productId).toBe(PRODUCTS.proLaunch);
    expect(none.manager.priceOf(PRODUCTS.proLaunch)).toMatchObject({ display: "$14.99", fromStore: false });
    await none.manager.buy(PRODUCTS.proLaunch);
    expect(none.manager.state.purchase).toEqual({ kind: "failed", productId: PRODUCTS.proLaunch, code: "store-unreachable" });
    expect(provider.purchaseCalls).toEqual([]);
  });

  it("Buy asks the store again when it had no price: out of reach says so, back in reach goes on", async () => {
    const provider = new FakeProvider("play");
    provider.reachable = false;
    const { manager } = build(provider);
    await manager.start();
    await manager.buy(PRODUCTS.pro);
    expect(manager.state.purchase).toEqual({ kind: "failed", productId: PRODUCTS.pro, code: "store-unreachable" });
    expect(provider.purchaseCalls).toEqual([]);
    provider.reachable = true;
    provider.listed = [{ id: "inborn.pro", displayPrice: "19,99 €", currency: "EUR", price: 19.99 }];
    await manager.buy(PRODUCTS.pro);
    expect(provider.purchaseCalls).toEqual([PRODUCTS.pro]);
    expect(manager.priceOf(PRODUCTS.pro)).toMatchObject({ display: "19,99 €", fromStore: true });
  });

  it("Buy never charges for what the store, asked again, already knows as bought", async () => {
    const provider = new FakeProvider();
    provider.reachable = false;
    const { manager } = build(provider);
    await manager.start();
    provider.reachable = true;
    provider.owned = [raw()];
    await manager.buy(PRODUCTS.pro);
    expect(manager.tier).toBe("pro");
    expect(provider.purchaseCalls).toEqual([]);
    expect(manager.state.purchase).toEqual({ kind: "idle" });
  });
});
