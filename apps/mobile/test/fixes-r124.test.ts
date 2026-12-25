import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * F452. The web About read "1.0.0 (web) 91e91773d705" at HEAD e3d19aca: the web gets `Constants.expoConfig` from a
 * babel transform of expo-constants that Metro caches in $TMPDIR/metro-cache under a key without the app config, so
 * every checkout on the machine reused the config of whichever build filled that entry first.
 */
describe("F452 · the build stamp is always HEAD", () => {
  const MOBILE = join(__dirname, "..");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const buildInfo = require("../scripts/build-info.cjs") as { BUILD_INFO_FILE: string; currentBuildInfo: () => { commit: string; builtAt: string }; writeBuildInfo: (i?: { commit: string; builtAt: string }) => { commit: string; builtAt: string } };
  const head = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { cwd: MOBILE }).toString().trim();

  it("the stamp is HEAD's 12 hex and today's date", () => {
    expect(buildInfo.currentBuildInfo()).toEqual({ commit: head, builtAt: new Date().toISOString().slice(0, 10) });
  });

  it("the generated file holds it, is left alone when unchanged, and is git-ignored", () => {
    buildInfo.writeBuildInfo();
    expect(JSON.parse(readFileSync(buildInfo.BUILD_INFO_FILE, "utf8"))).toEqual(buildInfo.currentBuildInfo());
    const before = statSync(buildInfo.BUILD_INFO_FILE).mtimeMs;
    buildInfo.writeBuildInfo();
    expect(statSync(buildInfo.BUILD_INFO_FILE).mtimeMs).toBe(before);
    expect(execFileSync("git", ["check-ignore", buildInfo.BUILD_INFO_FILE], { cwd: MOBILE }).toString().trim()).toBe(buildInfo.BUILD_INFO_FILE);
  });

  it("About and Proof read the generated file, and the config no longer carries the stamp", () => {
    const src = (rel: string) => readFileSync(join(MOBILE, rel), "utf8");
    expect(src("src/lib/appInfo.ts")).toContain('import BUILD from "./buildInfo.generated.json";');
    for (const rel of ["src/screens/About/About.tsx", "src/screens/Proof/Proof.tsx", "src/lib/appInfo.ts"]) {
      expect(src(rel), rel).not.toMatch(/extra\??\.(commit|builtAt)|expoConfig\?\.extra \?\? \{\}/);
    }
    expect(src("src/screens/About/About.tsx")).toContain("buildHash()");
    expect(src("src/screens/Proof/Proof.tsx")).toContain("builtOn()");
    const config = src("app.config.ts");
    expect(config).toMatch(/^writeBuildInfo\(\);$/m);
    expect(config).toContain("extra: { devVariant: dev },");
    expect(config).not.toContain("rev-parse");
  });

  it("the transformer's cache key follows the public app config (another variant, another key)", () => {
    const key = (variant?: string) =>
      execFileSync(process.execPath, ["-e", 'const t=require("./metro/mdTransformer.js");process.stdout.write(t.getCacheKey({projectRoot:process.cwd()}))'], { cwd: MOBILE, env: { ...process.env, APP_VARIANT: variant ?? "" }, stdio: ["ignore", "pipe", "ignore"] }).toString();
    const release = key();
    expect(release.split(":").pop()).toMatch(/^[0-9a-f]{64}$/);
    expect(key()).toBe(release);
    expect(key("development")).not.toBe(release);
  }, 60_000);
});
