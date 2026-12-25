import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { SECURE_ITEMS } from "../storage/secureItems";
import { formatLockRecord, parseLockRecord, type LockRecord } from "./attempts";

const ITEM = SECURE_ITEMS.passcode;
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

async function read(): Promise<LockRecord> {
  if (Platform.OS === "web") return parseLockRecord(globalThis.localStorage?.getItem(ITEM) ?? null);
  return parseLockRecord(await SecureStore.getItemAsync(ITEM, OPTIONS));
}

async function write(record: LockRecord): Promise<void> {
  const value = formatLockRecord(record);
  if (Platform.OS === "web") {
    if (value === null) globalThis.localStorage?.removeItem(ITEM);
    else globalThis.localStorage?.setItem(ITEM, value);
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(ITEM, OPTIONS);
  else await SecureStore.setItemAsync(ITEM, value, OPTIONS);
}

const digest = (salt: string, code: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${code}`);

/** Salted SHA-256 in the Keychain/Keystore (web: the origin's storage). The code itself is never stored. */
export async function setPasscode(code: string): Promise<void> {
  const salt = Array.from(await Crypto.getRandomBytesAsync(16), (b) => b.toString(16).padStart(2, "0")).join("");
  await write({ salt, hash: await digest(salt, code), failed: 0 });
}

export async function hasPasscode(): Promise<boolean> {
  return !!(await read()).hash;
}

export async function verifyPasscode(code: string): Promise<boolean> {
  const { salt, hash } = await read();
  if (!salt || !hash) return false;
  return (await digest(salt, code)) === hash;
}

/** Wrong tries since the last right one; they live beside the hash, so a restart does not start the count again. */
export const readFailed = async (): Promise<number> => (await read()).failed;
export const writeFailed = async (failed: number): Promise<void> => write({ ...(await read()), failed });
