import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * F200. §13.4 is zero third-party JS on every path, not on the first one: a check that finds the literal once passes a
 * `_headers` whose later per-path block lets in another source. The site's own player is the one script, so 'self'.
 */
const repo = join(__dirname, "../../..");
let headerProblems: (headers: string) => string[];
beforeAll(async () => {
  const mod = (await import(/* @vite-ignore */ join(repo, "apps/site/headerCheck.mjs"))) as { headerProblems: (h: string) => string[] };
  headerProblems = mod.headerProblems;
});

const TEMPLATE = () => readFileSync(join(repo, "apps/site/public/_headers"), "utf8");

describe("F200 · the site's script-src gate", () => {
  it("passes the headers the site actually ships", () => {
    expect(headerProblems(TEMPLATE())).toEqual([]);
  });

  it("fails a later per-path block that lets in another source", () => {
    const weakened = `${TEMPLATE()}\n/support\n  Content-Security-Policy: default-src 'none'; script-src 'self' https://cdn.example.com\n`;
    expect(headerProblems(weakened)).toEqual([expect.stringContaining("script-src must be 'self', not 'self' https://cdn.example.com")]);
  });

  it("fails an unsafe-inline or a host allow-list wherever it appears", () => {
    for (const value of ["'unsafe-inline'", "https://cdn.example.com", "'self' 'wasm-unsafe-eval'"]) {
      const weakened = TEMPLATE().replace("script-src 'self'", `script-src ${value}`);
      expect(headerProblems(weakened).join(" "), value).toContain("script-src");
    }
  });

  it("lets the player fetch its sound from this site and from nowhere else", () => {
    expect(headerProblems(TEMPLATE().replace("connect-src 'self'", "connect-src https:"))).toEqual([expect.stringContaining("connect-src must be 'self'")]);
  });

  it("still fails a file that dropped the directive or the base policy", () => {
    expect(headerProblems(TEMPLATE().replace("script-src 'self'; ", ""))).toEqual([expect.stringContaining("script-src must be 'self'")]);
    expect(headerProblems(TEMPLATE().replace("default-src 'none'", "default-src 'self'"))).toEqual([expect.stringContaining("default-src 'none'")]);
  });

  it("keeps the form-action rule: the site has no form, so 'none'", () => {
    expect(headerProblems(TEMPLATE().replace("form-action 'none'", "form-action https://app.inbornapp.com"))).toEqual([expect.stringContaining("form-action")]);
  });
});
