import { deviceClass } from "../device/signals";
import { machineOf, type DeviceNoun } from "./machine";

/**
 * The `{device}` argument of every "stays on this …" string (§9.9): English prints the value as is, the other locales
 * inflect it with an ICU select. Read once per launch; the class cannot change while the app runs.
 */
let cached: DeviceNoun | null = null;

export function deviceNoun(): DeviceNoun {
  return (cached ??= classify());
}

function classify(): DeviceNoun {
  const cls = deviceClass();
  if (cls === "browser") return machineOf(navigator);
  return cls === "phone" || cls === "tablet" ? cls : "computer";
}
