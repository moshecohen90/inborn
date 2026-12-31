import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { describe, expect, it } from "vitest";

const repo = join(__dirname, "../../..");

/** Only four digits of each hash: enough to recognise the value in a file, too few to work it out from here. */
const FORBIDDEN: { label: string; shape: RegExp; hash: string }[] = [
  { label: "a test iPhone's device id", shape: /(?<![0-9A-Fa-f])[0-9A-F]{8}-[0-9A-F]{16}(?![0-9A-Fa-f])/g, hash: "bb8e" },
  { label: "a test phone's serial", shape: /(?<![0-9A-Za-z])[0-9a-f]{8}(?![0-9A-Za-z])/g, hash: "c802" },
  { label: "a store key id", shape: /(?<![0-9A-Za-z])[0-9A-Z]{10}(?![0-9A-Za-z])/g, hash: "3200" },
];
const hashOf = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 4);
const found = (content: string) =>
  FORBIDDEN.filter(({ shape, hash }) => [...new Set(content.match(shape))].some((value) => hashOf(value) === hash)).map((f) => f.label);

const MAX_BYTES = 2 * 1024 * 1024;
const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".zip", ".gz", ".tgz",
  ".woff", ".woff2", ".ttf", ".otf", ".mp3", ".mp4", ".mov", ".wav", ".m4a",
  ".aab", ".apk", ".ipa", ".p8", ".p12", ".keystore", ".jar", ".so", ".db", ".sqlite",
]);

function trackedFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8" });
  return out.split("\0").filter(Boolean);
}

/**
 * Repo is public (moshecohen90/inborn): a device UDID/serial or ASC key id landing in a tracked
 * file identifies Moshe's personal hardware/account, so this fails the build the moment one comes back.
 */
describe("no personal device identifiers or ASC key ids in tracked files", () => {
  it("scans every tracked text file for the forbidden literals", () => {
    const hits: string[] = [];
    for (const rel of trackedFiles()) {
      if (BINARY_EXT.has(extname(rel).toLowerCase())) continue;
      const abs = join(repo, rel);
      let size: number;
      try {
        size = statSync(abs).size;
      } catch {
        continue; // deleted-but-staged edge case; nothing to scan
      }
      if (size > MAX_BYTES) continue;
      let content: string;
      try {
        content = readFileSync(abs, "utf8");
      } catch {
        continue; // not readable as utf8 text (binary without a recognised extension)
      }
      for (const label of found(content)) hits.push(`${rel}: ${label}`);
    }
    expect(hits).toEqual([]);
  });
});

/**
 * F301. The HEAD scan above is only half the question on a public repo: a patch is served to anyone, so a
 * placeholder at HEAD hides nothing. The history sweep is a lead-run script, because it is red until the history is
 * rewritten and a red gate inside `pnpm test` would just be switched off. This keeps the two from drifting apart.
 */
describe("the history sweep exists beside the HEAD scan", () => {
  const script = join(repo, "scripts/check-history-ids.sh");
  it("is a runnable script that looks for the same three identifiers", () => {
    const src = readFileSync(script, "utf8");
    expect(statSync(script).mode & 0o111, "not executable").toBeGreaterThan(0);
    for (const label of ["iPhone UDID", "OnePlus 6T serial", "ASC key id"]) expect(src).toContain(label);
    expect(found(src), "the script must not carry the values it hunts for").toEqual([]);
  });

  it("the engineering log states that the history was not rewritten as a decision, not as an impossibility", () => {
    const log = readFileSync(join(repo, "docs/engineering-log.md"), "utf8");
    expect(log, "the old claim").not.toContain("The history is not rewritten and cannot be");
    expect(log).toContain("scripts/check-history-ids.sh");
  });
});
