#!/usr/bin/env node
/**
 * Puts the files that ship inside the app, for speech (apps/mobile/speech-files.json) and for reading scans
 * (modules/doc-extract/ocr-files.json), into INBORN_MODELS_DIR, default `<repo>/.models`. All are public; a file whose
 * bytes do not match the pinned sha256 is never kept.
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir = process.env.INBORN_MODELS_DIR || path.join(repo, ".models");
const files = ["speech-files.json", "modules/doc-extract/ocr-files.json"].flatMap((list) => JSON.parse(readFileSync(path.join(repo, "apps/mobile", list), "utf8")));

async function sha256(file) {
  const h = createHash("sha256");
  await pipeline(createReadStream(file), h);
  return h.digest("hex");
}

/* The hosts of these files answer 503 now and then, and one refusal stopped a whole build. */
async function reach(url, tries = 5) {
  const res = await fetch(url).catch((e) => ({ ok: false, status: String(e) }));
  if (res.ok || tries === 1 || (typeof res.status === "number" && res.status < 500 && res.status !== 429)) return res;
  await new Promise((r) => setTimeout(r, 40_000 / tries));
  return reach(url, tries - 1);
}

for (const f of files) {
  const dest = path.join(dir, f.file);
  mkdirSync(path.dirname(dest), { recursive: true });
  if (existsSync(dest) && (await sha256(dest)) === f.sha256) {
    console.log(`${f.file}: already here`);
    continue;
  }
  const part = `${dest}.part`;
  const res = await reach(f.url);
  if (!res.ok || !res.body) throw new Error(`${f.file}: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(part));
  const got = await sha256(part);
  if (got !== f.sha256) {
    rmSync(part, { force: true });
    throw new Error(`${f.file}: sha256 ${got}, expected ${f.sha256}`);
  }
  renameSync(part, dest);
  console.log(`${f.file}: ${(f.bytes / 1e6).toFixed(1)} MB`);
}
