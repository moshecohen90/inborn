import { Platform } from "react-native";
import { LicenceManager } from "@inborn/core";
import { DEV_TIER, LAUNCH_AT } from "./devFlags";
import { createStoreProvider } from "./provider";
import { cacheStorage, randomNonce, storageSecretHex } from "./storage";
import { verifyProof } from "./verify";

let instance: LicenceManager | null = null;
let starting: Promise<LicenceManager> | null = null;
let asking: Promise<void> | null = null;

/** On iPhone Inborn itself would be the one to connect, so the App Store waits for the Premium page or Restore. Play is asked through the Play app. */
const ASKS_AT_START = Platform.OS !== "ios";
/** How long the way to the Premium page waits for the store; the page itself can show a slower one. */
const OFFER_PATIENCE_MS = 1_500;

const ask = (manager: LicenceManager): Promise<void> => (asking ??= (manager.state.phase === "ready" ? manager.refresh() : manager.start()).finally(() => (asking = null)));

/** Asks the store what is owned and what it costs; callers at the same time share one answer. */
export const askStore = async (): Promise<void> => ask(await getLicence());

/** Whether the Premium page has something to sell to this person. A store that is slow or out of reach counts as yes: the page says so itself. */
export async function readyForOffer(): Promise<boolean> {
  const manager = await getLicence();
  if (!manager.store) return false;
  if (manager.state.storeReachable === null) await Promise.race([ask(manager), new Promise((r) => setTimeout(r, OFFER_PATIENCE_MS))]);
  return manager.offers().length > 0;
}

/** The one licence manager of the process, handed out as soon as it knows what this device remembers; the store's answer, once asked, follows through `subscribe`. */
export function getLicence(): Promise<LicenceManager> {
  if (instance) return Promise.resolve(instance);
  if (!starting) {
    starting = (async () => {
      let secret: string;
      let cache = cacheStorage();
      try {
        secret = await storageSecretHex();
      } catch (e: unknown) {
        /* No Keychain (unsigned simulator build, locked device): the store still answers, only the sealed cache is skipped this run. */
        console.warn("[licence] storage secret unavailable; cache disabled for this run", e);
        secret = Array.from(randomNonce(), (b) => b.toString(16).padStart(2, "0")).join("").padEnd(64, "0").slice(0, 64);
        cache = { load: async () => null, save: async () => undefined, clear: async () => undefined };
      }
      const manager = new LicenceManager({ provider: createStoreProvider(), cache, storageSecretHex: secret, randomNonce, verify: verifyProof, launchAt: LAUNCH_AT, log: (m) => console.info(`[licence] ${m}`) });
      if (DEV_TIER) manager.pretendTier(DEV_TIER);
      await manager.open();
      instance = manager;
      if (ASKS_AT_START) void ask(manager);
      return manager;
    })();
  }
  return starting;
}

/** Synchronous peek for code that runs before or without the hook (null until `getLicence()` resolved once). */
export const licenceIfStarted = (): LicenceManager | null => instance;

/**
 * Emergency wipe hook for the shell stream (spec §7.5): drops the sealed entitlement cache and the desktop licence
 * file. The store still knows the purchase, so "Restore purchases" brings it back; nothing is refunded.
 */
export async function wipeLicence(): Promise<void> {
  const manager = instance ?? (starting ? await starting.catch(() => null) : null);
  if (manager) {
    await manager.wipe();
    rekeyPending = true;
    return;
  }
  await cacheStorage().clear();
}

/* The wipe deleted the database key the cache key is derived from; the boot after it creates the new one. */
let rekeyPending = false;

/** After the boot that follows Delete everything: the cache is sealed under the new database key, and the store says again what was bought (on iPhone when Premium or Restore asks it). */
export async function rekeyLicence(): Promise<void> {
  if (!instance || !rekeyPending) return;
  rekeyPending = false;
  instance.rekey(await storageSecretHex());
  if (ASKS_AT_START) await instance.refresh();
}
