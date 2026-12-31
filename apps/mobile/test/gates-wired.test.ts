import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { FEATURE_LIST } from "@inborn/core";

const root = join(__dirname, "../src");

function* walk(dir: string): Generator<string> {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.tsx?$/.test(f)) yield p;
  }
}

const sources = [...walk(root)].map((p) => ({ path: p.slice(root.length + 1), src: readFileSync(p, "utf8") }));
/* `proModels` is asked by name inside the value moments, on a screen's behalf. */
const moments = readFileSync(join(__dirname, "../../../packages/core/src/licence/moments.ts"), "utf8");
const all = [...sources.map((s) => s.src), moments].join("\n");

/**
 * F42's shape: a mechanism built, translated and wired to the edge, that no screen ever asks. A gate key nobody calls
 * is a line on the paywall nobody enforces.
 */
describe("every gate key is asked by a screen", () => {
  /* The comparison screen is not built yet; it leaves this list in the change that builds it. */
  const NOT_BUILT = ["compare"];
  it("no key in FEATURES is dead", () => {
    expect(FEATURE_LIST.filter((f) => !new RegExp(`["']${f}["']`).test(all))).toEqual(NOT_BUILT);
  });

  it("the model moment is itself reached from a screen", () => {
    expect(sources.map((s) => s.src).join("\n")).toContain('kind: "model"');
  });
});

/** Every door into the document library is a known one, so a check added to them covers all of them (QA F72). */
describe("the document intake doors", () => {
  const doors = ["documents/importPicker.ts", "documents/pickPlan.ts", "screens/Chat.tsx", "screens/documents/DocumentsScreen.tsx"];

  it("no other module calls library.importFile", () => {
    /* A test drives the library directly on purpose; a door is production code. */
    /* The desktop's own importFile (a model file, not a document) is a different door. */
    const callers = sources.filter((s) => !/\.test\.tsx?$/.test(s.path) && !/^vault\//.test(s.path) && /\.importFile\(/.test(s.src) && !/\bDEV_|devFileUri/.test(s.src)).map((s) => s.path);
    for (const c of callers) expect(doors, `${c} calls importFile`).toContain(c);
  });
});
