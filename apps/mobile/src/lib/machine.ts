export type DeviceNoun = "phone" | "tablet" | "computer";

/** The machine a browser runs on. An iPad's Safari says it is a Mac, and only the touch points tell them apart. */
export function machineOf({ userAgent, maxTouchPoints }: Pick<Navigator, "userAgent" | "maxTouchPoints">): DeviceNoun {
  if (/iPad|Tablet/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return "tablet";
  if (/iPhone|iPod/.test(userAgent)) return "phone";
  if (/Android/.test(userAgent)) return /Mobile/.test(userAgent) ? "phone" : "tablet";
  return "computer";
}
