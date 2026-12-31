import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { PAYWALL_REASONS } from "@inborn/core";

const root = join(__dirname, "../src");

function* walk(dir: string): Generator<string> {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.tsx?$/.test(f)) yield p;
  }
}

const sources = [...walk(root)].map((p) => ({ path: p.slice(root.length + 1), src: readFileSync(p, "utf8") }));
const read = (rel: string) => sources.find((s) => s.path === rel)!.src;
const all = sources.map((s) => s.src).join("\n");

/**
 * F145. Round 39: every locked tap opens S60 saying why. A refusal that pushes a bare "/paywall" is the bug — the
 * person meets a price list that never mentions the thing they just tried.
 */
describe("F145 · every paywall door carries its reason", () => {
  it("no screen pushes the route by hand any more: `openPaywall` is the only door", () => {
    const byHand = sources.filter((s) => s.path !== "licence/openPaywall.ts" && /push\(\s*["'`]\/paywall/.test(s.src));
    expect(byHand.map((s) => s.path)).toEqual([]);
  });
  it("no refusal calls the host with an empty reason", () => {
    const bare = sources.filter((s) => /onOpenPaywall\?\.\(\)/.test(s.src) || /onUnlock\?\.\(\)/.test(s.src));
    expect(bare.map((s) => s.path)).toEqual([]);
  });
  it("every reason a screen passes is one the paywall knows", () => {
    const passed = new Set<string>();
    for (const { src } of sources) for (const m of src.matchAll(/(?:onOpenPaywall|onUnlock)\?\.\(\s*"([a-zA-Z]+)"/g)) passed.add(m[1]!);
    for (const m of all.matchAll(/openPaywall\(\s*"([a-zA-Z]+)"/g)) passed.add(m[1]!);
    expect([...passed].filter((r) => !(PAYWALL_REASONS as readonly string[]).includes(r))).toEqual([]);
    expect(passed.size).toBeGreaterThan(1);
  });
  it("the route turns ?reason= into the line, and refuses anything not on the list", () => {
    const route = read("app/paywall.tsx");
    expect(route).toContain("readReason(reason, PAYWALL_REASONS)");
    expect(read("licence/openPaywall.ts")).toContain("known: readonly PaywallReason[]");
    expect(read("screens/paywall/PaywallScreen.tsx")).toContain("paywall.why.${reason}");
  });
});

/** F147. Nothing in the app said Pro existed until something was refused. */
describe("F147 · Pro has a visible front door", () => {
  it("Settings has the Inborn Pro row: tier badge, sub-line per tier, and the way in", () => {
    const settings = read("screens/Settings/Settings.tsx");
    expect(settings).toContain('<Section title={t("paywall.entry.title")}>');
    expect(settings).toContain('testID="row-pro"');
    expect(settings).toContain("t(`paywall.entry.sub.${tier}`)");
    expect(settings).toContain("t(`paywall.tier.${tier}`)");
    expect(settings).toContain("onPress={() => openPaywall()}");
  });
  it("the entry opens S60 with no reason, because nothing was refused", () => {
    expect(read("screens/Settings/Settings.tsx")).not.toMatch(/openPaywall\("/);
  });
});

/** The paywall once priced a tier without saying what it adds to the free app. */
describe("the paywall says what Premium does beside what Free does", () => {
  it("on the phone, on the computer and in the browser, from the one list the gates use", () => {
    const table = read("screens/paywall/PlanTable.tsx");
    expect(table).toContain("paywallBullets(place, reason, writes).map");
    expect(table).toContain("t(`paywall.row.${feature}.free`, ");
    expect(table).toContain("t(`paywall.row.${feature}.pro`)");
    expect(read("screens/paywall/PaywallScreen.tsx")).toContain("<PlanTable place={place} reason={reason} writes={writes} owned={owned} />");
    expect(read("screens/paywall/WebStoreBlock.tsx")).toContain('<PlanTable place="phone" />');
  });
});

/** Moshe 28.12.2026: Premium is a step of the opening, and it can be skipped. */
describe("Premium comes once the opening is done", () => {
  const home = read("screens/home/Home.tsx");
  const screen = read("screens/paywall/PaywallScreen.tsx");
  it("skipping the opening skips Premium too", () => {
    expect(home).toContain("onSkip={() => updatePrefs({ openingSeen: true })}");
  });
  it("whoever has nothing to buy goes straight on", () => {
    expect(home).toMatch(/if \(!offer\) return updatePrefs\(\{ openingSeen: true \}\);[\s\S]{0,60}openPaywall\(undefined, \{ intro: true \}\);/);
  });
  it("going on without buying stands under the button that buys, and the cross does the same", () => {
    expect(screen).toMatch(/testID="paywall-free"[^>]*onPress=\{onClose\}/);
    expect(screen).toMatch(/styles\.underlined, styles\.goOnText, \{ color: theme\.text \}\]\}>\{intro \? t\("paywall\.free"\) : t\("paywall\.notNow"\)\}/);
    expect(screen).toMatch(/testID="close-paywall"[^>]*onPress=\{onClose\}/);
  });
  it("both stand in the first frame, before the licence is read", () => {
    const early = screen.slice(screen.indexOf("if (!manager || !state) {"), screen.indexOf("const store = manager.store;"));
    expect(early).toContain("{cross}");
    expect(early).toContain("{goOn}");
  });
  it("the second tap on the step before cannot buy: both buttons stand on one spot", () => {
    expect(screen).toContain("Date.now() - shownAt.current < SECOND_TAP_MS ? undefined : fresh(");
  });
  it("it says nobody was refused anything", () => {
    expect(screen).toContain("{reason && !intro && !owned ? (");
  });
});

/**
 * F149. In a browser the paywall said only "Pro is sold in the apps" and named no price: the reader could not tell
 * what Pro costs or where to get it.
 */
describe("F149 · the browser paywall names the price and the way to buy", () => {
  const block = read("screens/paywall/WebStoreBlock.tsx");
  it("replaces the bare no-store line", () => {
    const screen = read("screens/paywall/PaywallScreen.tsx");
    expect(screen).toContain("{store === null ? (\n          <WebStoreBlock theme={theme} />");
  });
  it("takes the price from the catalogue, never from a literal in the page", () => {
    expect(block).toContain("offersFor(\"free\", Date.now(), null)");
    expect(block).toContain("fallbackPrice(offer.productId).display");
    expect(block).not.toMatch(/\$\s?\d/);
    expect(block).toContain('t("paywall.web.priceNote")');
  });
  /* Windows and macOS have no listing, and the site's Get section says so; a Desktop button contradicted it (MosheAI item 8, 24.9). */
  it("offers only the two stores that have a listing", () => {
    /* F410: the two stores are drawn by StoreBadges, which names only appStore and play. */
    const badges = readFileSync(join(__dirname, "../src/web/StoreBadges.tsx"), "utf8");
    expect(block).toContain('<StoreBadges testID="web-get" />');
    expect(block).not.toContain('"desktop"');
    expect(badges).toContain('(["appStore", "play"] as const)');
    expect(badges).not.toContain('"desktop"');
    expect(badges).toContain("testID={`${testID}-${where}`}");
    expect(badges).toContain("STORE_LINKS[where]");
  });
  it("keeps the promise that the browser stays free", () => {
    expect(block).toContain('testID="web-stays-free"');
    expect(block).toContain('t("paywall.noStore")');
  });
  it("every store link is a real https URL on our own origin until a listing is live", () => {
    const links = read("web/links.ts");
    const urls = [...links.matchAll(/(appStore|play|desktop):\s*`?([^,\n]+)/g)].map((m) => m[2]!);
    expect(urls.length).toBe(3);
    for (const u of urls) expect(u).toContain("GET_APP_URL");
  });
});

/**
 * F292. Round 62: the Folders PRO tag landed on `/paywall?reason=[object Object]` with no why-line. `unlock` defaulted
 * its reason, which made `onPress={unlock}` typecheck, and React Native hands a press handler the gesture event — so the
 * default never applied and the event became the reason. The reason is a required parameter, so the compiler
 * refuses a bare handler.
 */
describe("F292 · a press event can never become the paywall reason", () => {
  it("no paywall handler defaults its reason, which is what let the event through", () => {
    const defaulted = sources.filter((s) => /\(\s*\w+\s*:\s*PaywallReason\s*=/.test(s.src));
    expect(defaulted.map((s) => s.path)).toEqual([]);
  });

  it("every reason any call site passes is a PAYWALL_REASONS key", () => {
    const passed = new Set<string>();
    for (const { src } of sources) {
      for (const m of src.matchAll(/(?:onOpenPaywall|onUnlock|unlock|openPaywall)\??\.?\(\s*"([a-zA-Z]+)"/g)) passed.add(m[1]!);
    }
    expect([...passed].filter((r) => !(PAYWALL_REASONS as readonly string[]).includes(r))).toEqual([]);
    expect(passed.size).toBeGreaterThan(1);
  });
});
