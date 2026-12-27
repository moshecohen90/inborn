import { existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/** playwright-core from PLAYWRIGHT_CORE_DIR: a node_modules folder that holds it, e.g. one in the npx cache. */
export function loadPlaywright() {
  const dir = process.env.PLAYWRIGHT_CORE_DIR;
  if (!dir) return null;
  try {
    return createRequire(path.join(dir, "/"))("playwright-core");
  } catch {
    return null;
  }
}

/* An alpha playwright-core asks for a newer revision than the cache holds; any installed headless shell renders these pages. */
export function findChromium(chromium) {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const wanted = chromium.executablePath();
  if (existsSync(wanted)) return wanted;
  const cache = /^(.*)\/chromium[^/]*-\d+\//.exec(wanted)?.[1];
  if (!cache || !existsSync(cache)) return null;
  const shells = readdirSync(cache).filter((d) => /^chromium_headless_shell-\d+$/.test(d)).sort().reverse();
  return shells.flatMap((d) => readdirSync(path.join(cache, d)).map((sub) => path.join(cache, d, sub, "chrome-headless-shell"))).find((p) => existsSync(p)) ?? null;
}
