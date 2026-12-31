export interface PermissionRow {
  key: "internet" | "network";
  /** "none" is Android's missing INTERNET permission; iOS and a browser have no such permission to leave out. */
  state: "none" | "ios" | "web" | "granted";
}

/** What the proof screen lists (S50). On Android `granted` is the system's own answer about this install; until it came (null) no line is shown. */
export function permissionRows(os: string, granted: boolean | null): PermissionRow[] {
  if (os === "android") return granted === null ? [] : [{ key: "internet", state: granted ? "granted" : "none" }];
  return [{ key: "network", state: os === "ios" ? "ios" : "web" }];
}
