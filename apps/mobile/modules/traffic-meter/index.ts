import { requireOptionalNativeModule } from "expo";

export interface UidBytes {
  tx: number;
  rx: number;
}

interface NativeTrafficMeter {
  getUidBytes(): UidBytes | null;
}

/** Android only: bytes our uid sent/received since boot (TrafficStats). iOS has no per-app counter; web has no native part. */
const native = requireOptionalNativeModule<NativeTrafficMeter>("TrafficMeter");

let counts: boolean | undefined;

/** False where there is no counter, or where this device's kernel does not keep one: a missing number must never read as "0 bytes". */
export function hasTrafficCounter(): boolean {
  if (!native) return false;
  if (counts !== undefined) return counts;
  try {
    counts = native.getUidBytes() !== null;
  } catch {
    /* A read that failed says nothing about the device, so it is asked again. */
    return true;
  }
  return counts;
}

/** Null where `hasTrafficCounter` is false. */
export function getUidBytes(): UidBytes | null {
  return native?.getUidBytes() ?? null;
}
