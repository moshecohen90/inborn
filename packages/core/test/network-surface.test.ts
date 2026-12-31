import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every place in the shipped code that can open a connection, or ask the system to. A file that starts using one of
 * these calls, or stops, fails here until this list and PRIVACY-CHECK.md say so.
 */
const repo = join(import.meta.dirname, "../../..");

const ROOTS = ["apps/mobile/src", "apps/mobile/modules", "apps/mobile/public", "apps/mobile/plugins", "apps/desktop/src-tauri/src", "packages/core/src", "packages/ui/src", "packages/i18n/src", "apps/web"];
const CODE = /\.(tsx?|jsx?|mjs|cjs|kt|java|swift|mm?|h|cpp|rs|html)$/;
/* public/wllama and public/pdfjs are copied out of node_modules at build time, so a fresh clone does not have them. */
const SKIP = /(^|\/)(node_modules|build|dist|\.cxx|Pods|target|public\/wllama|public\/pdfjs)(\/|$)|\.test\.[a-z]+$/;

const REACHES_OUT =
  /\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|RTCPeerConnection|importScripts|<WebView|WKWebView|\bURLSession|NWConnection|CFSocket|CFStream|HttpURLConnection|openConnection\(|okhttp|java\.net\.(?!URI|URL(?:De|En)coder)|\bSocket\(|TcpStream|UdpSocket|reqwest|ureq::|hyper::|tauri_plugin_updater|DownloadTask\b|downloadAsync|expo-iap|axios/;

const KNOWN: Record<string, string> = {
  "apps/mobile/src/vault/httpsDelivery.ts": "iPhone: downloads the model the user asked for, from models.inbornapp.com",
  "apps/mobile/src/web/modelDelivery.ts": "browser: reads the model list from the page's own address",
  "apps/mobile/public/model-worker.js": "browser: downloads the model the user asked for, from models.inbornapp.com",
  "apps/mobile/src/documents/files.ts": "browser: reads a file of this page; another site's address is refused",
  "apps/mobile/modules/asset-packs/index.ts": "Android: asks Google Play to deliver a model",
  "apps/mobile/modules/asset-packs/android/src/main/java/com/inbornapp/assetpacks/AssetPacksModule.kt": "Android: asks Google Play to deliver a model",
  "apps/mobile/src/licence/provider.native.ts": "phones: price and purchase, through the store's own library",
  "apps/desktop/src-tauri/src/main.rs": "computer: registers the updater",
  "apps/desktop/src-tauri/src/updater.rs": "computer: looks for an update when the user asks, at updates.inbornapp.com",
  "apps/mobile/src/qa/runtime.ts": "test builds only: a download probe",
  "apps/mobile/src/qa/steps.ts": "test builds only: a comment about the probe",
  "apps/mobile/src/vault/devOffline.ts": "test builds only: a comment about a simulated lost connection",
  "apps/desktop/src-tauri/src/qa_transport.rs": "test builds only (cargo feature qa)",
  "apps/desktop/src-tauri/src/qa.rs": "test builds only (cargo feature qa)",
};

/** Hosts that may be written as an address in the code. */
const HOSTS: Record<string, string> = {
  "models.inbornapp.com": "the models",
  "app.inbornapp.com": "the browser version itself",
  "inbornapp.com": "a link the user taps",
  "updates.inbornapp.com": "the computer app's update check",
  "reports.exodus-privacy.eu.org": "a link the user taps",
  "ipc.localhost": "the computer app's window talking to its own program",
  "cv.iptc.org": "a label inside an exported file, never opened",
  "schemas.openxmlformats.org": "a label inside a Word file, never opened",
};

const files = ROOTS.flatMap((root) =>
  readdirSync(join(repo, root), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && CODE.test(e.name))
    .map((e) => relative(repo, join(e.parentPath, e.name)))
    .filter((p) => !SKIP.test(p)),
);
const read = (p: string): string => readFileSync(join(repo, p), "utf8");

describe("what the shipped code can connect to", () => {
  it("only the known files can open a connection", () => {
    expect(files.length).toBeGreaterThan(300);
    expect(files.filter((p) => REACHES_OUT.test(read(p))).sort()).toEqual(Object.keys(KNOWN).sort());
  });

  it("only the known hosts are written in the code", () => {
    const found = new Map<string, string>();
    for (const p of files) {
      if (/^apps\/mobile\/public\//.test(p)) continue;
      for (const [, host] of read(p).matchAll(/["'`]https?:\/\/([a-z0-9.-]+)/gi)) if (!found.has(host!)) found.set(host!, p);
    }
    expect(Object.fromEntries([...found].filter(([host]) => !(host in HOSTS)))).toEqual({});
  });

  it("PRIVACY-CHECK.md names every file that is not a test build's", () => {
    const page = read("PRIVACY-CHECK.md");
    for (const [p, why] of Object.entries(KNOWN)) if (!why.startsWith("test builds only")) expect(page, p).toContain(p);
  });

  it("the computer app's updater and the page that lists it name the same host", () => {
    expect(read("apps/desktop/src-tauri/src/updater.rs")).toContain('"updates.inbornapp.com"');
    expect(read("apps/desktop/src-tauri/tauri.conf.json")).toContain("https://updates.inbornapp.com/");
  });
});
