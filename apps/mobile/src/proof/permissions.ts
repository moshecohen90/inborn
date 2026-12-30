export interface PermissionRow {
  key: "internet" | "network";
  /** "none" is Android's missing INTERNET permission; iOS and a browser have no such permission to leave out. */
  state: "none" | "ios" | "web" | "granted";
}

/** What the proof screen lists (S50): the network permission only, the one line the app can state without asking the system. */
export function permissionRows(os: string, dev: boolean): PermissionRow[] {
  if (os === "android") return [{ key: "internet", state: dev ? "granted" : "none" }];
  return [{ key: "network", state: os === "ios" ? "ios" : "web" }];
}
