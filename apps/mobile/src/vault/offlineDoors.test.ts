import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { BUNDLED_MANIFEST, type CatalogModel, type InstallState } from "@inborn/core";

/*
 * Round 130, the founder's question: a download tapped in Airplane Mode. Every door now says the phone is offline,
 * that a download is the one thing that needs internet, and that it starts by itself; each keeps its way out.
 */
vi.mock("react-native", () => {
  const host = (tag: string) => ({ children, testID }: { children?: ReactNode; testID?: string }) => createElement(tag, { "data-testid": testID }, children);
  return { Pressable: host("button"), View: host("div"), Text: host("span"), StyleSheet: { create: <T>(s: T) => s }, useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }), Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios ?? o.default } };
});
vi.mock("@inborn/ui", () => ({ MIN_TOUCH: 44, radius: {} }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string, o?: { defaultValue?: string }) => o?.defaultValue ?? k, i18n: { language: "en" } }) }));
vi.mock("../services/type", () => ({ useType: () => new Proxy({}, { get: () => ({}) }), font: () => ({}) }));
vi.mock("../lib/deviceNoun", () => ({ deviceNoun: () => "phone" }));
vi.mock("../services/theme", () => ({ useTheme: () => ({ theme: new Proxy({}, { get: () => "#000" }) }) }));
vi.mock("../components/shell/primitives", () => ({ Button: () => null }));
vi.mock("../components/shell/Sheet", () => ({ Sheet: () => null }));

const { ModelFileRow } = await import("../screens/Settings/ModelFileRow");
const { modelStatus } = await import("../screens/Settings/modelStatus");
const { bannerRows } = await import("../components/shell/bannerRows");
const { keepOpenNote } = await import("./keepOpen");
const serverRenderer: string = "react-dom/server";
const { renderToStaticMarkup } = (await import(serverRenderer)) as { renderToStaticMarkup: (el: ReactElement) => string };

const byId = (id: string): CatalogModel => BUNDLED_MANIFEST.models.find((m) => m.id === id)!;
const waiting = (bytes = 0, total = 0): InstallState => ({ kind: "delivering", via: "https", bytes, total, paused: false, waitingForWifi: false, needsConfirmation: false, waitingForNetwork: true });
const wifiWait: InstallState = { kind: "delivering", via: "https", bytes: 0, total: 0, paused: false, waitingForWifi: true, needsConfirmation: false };
const t = (k: string) => k;
const row = (state: InstallState) => {
  const model = byId("writer");
  return renderToStaticMarkup(createElement(ModelFileRow, { id: model.id, name: model.name, actions: [], ...modelStatus(t, { model, state }, { active: false, os: "ios" }) }));
};

describe("a file's row on the Storage screen", () => {
  it("says offline + what to do + that it starts by itself", () => {
    const html = row(waiting());
    expect(html).toContain('data-testid="model-offline-writer">vault.state.noInternet');
    expect(html).toContain("vault.state.waitingNetwork");
    expect(html).not.toContain("vault.state.waitingWifi");
    expect(html).not.toContain("vault.keepOpen");
  });
  it("keeps Cancel while it waits, and offers no Pause on bytes that are not moving", () => {
    const files = readFileSync(join(__dirname, "../screens/Settings/ModelFiles.tsx"), "utf8");
    expect(files).toMatch(/!state\.waitingForNetwork[^\n]*pause-/);
    expect(files).toMatch(/cancel-\$\{/);
  });
  it("the Wi-Fi wait keeps its own words and no offline line", () => {
    const html = row(wifiWait);
    expect(html).toContain("vault.state.waitingWifi");
    expect(html).not.toContain("vault.state.noInternet");
  });
  it("the iPhone 'keep the app open' note is off while nothing moves", () => {
    expect(keepOpenNote("ios", waiting())).toBe(false);
  });
});

describe("the strip under the header", () => {
  const device = { recommendation: { kind: "none" }, thermal: "nominal", battery: { level: 1 } } as never;
  const act = { dismissRepair() {}, manageStorage() {}, switchToInstant() {}, switchBack() {}, continueGeneration() {}, continuePaused() {} };
  const t = (k: string, o?: Record<string, unknown>) => `${k}${o ? JSON.stringify(o) : ""}`;
  it("says the model waits for a connection instead of 'Delivering 0%'", () => {
    const rows = bannerRows({ device, storageFull: false, repair: null, pausedHere: false, delivery: { id: "writer", status: "delivering", progress: 0, totalBytes: 1, source: "https", waiting: true } }, act, t);
    expect(rows.map((r) => r.text)).toEqual([expect.stringMatching(/^state\.deliveryWaiting.*models\.name\.writer/)]);
  });
});

describe("the copy", () => {
  const dir = join(__dirname, "../../../../packages/i18n/locales");
  const KEYS = ["vault.state.noInternet", "vault.state.noInternetOffline", "vault.state.waitingNetwork", "vault.confirm.offline", "vault.confirm.offlineOffline", "state.deliveryWaiting"];
  it("is in all eight languages and the pseudo-locale, and the phone wording names Airplane Mode and Wi-Fi", () => {
    for (const loc of ["en", "de", "es", "fr", "ja", "ko", "pt-BR", "zh-Hant", "pseudo"]) {
      const json = JSON.parse(readFileSync(join(dir, `${loc}.json`), "utf8")) as Record<string, string>;
      for (const k of KEYS) expect(json[k], `${loc} ${k}`).toBeTruthy();
      expect(json["vault.state.noInternet"], loc).toMatch(/Wi-Fi|Wï-Fï/);
    }
    const en = JSON.parse(readFileSync(join(dir, "en.json"), "utf8")) as Record<string, string>;
    expect(en["vault.state.noInternet"]).toContain("Airplane Mode");
    expect(en["vault.state.noInternetOffline"]).not.toContain("Airplane");
  });
});
