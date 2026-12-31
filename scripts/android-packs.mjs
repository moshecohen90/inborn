#!/usr/bin/env node
/**
 * The Play packs a store bundle must carry: every pack of the catalog, less those of text models no Android phone is
 * offered (packages/core/src/catalog/androidWriters.json).
 *
 *   node scripts/android-packs.mjs            # their names, one a line (scripts/check-android-bundle.sh)
 *   node scripts/android-packs.mjs --split    # cut each model that needs several packs into its pieces, in INBORN_MODELS_DIR
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, readFileSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (file) => JSON.parse(readFileSync(path.join(repo, file), "utf8"));

/** One entry per model that ships through Play: its packs in order, each with the piece of the file it holds. */
export function androidPacks(catalog = read("packages/core/src/catalog/manifest.json"), writers = read("packages/core/src/catalog/androidWriters.json")) {
  const offered = new Set(writers.map((w) => w.model));
  return catalog.models
    .filter((m) => m.role !== "chat" || offered.has(m.id))
    .map((m) => ({ model: m, packs: m.delivery.filter((d) => d.kind === "play-asset-pack") }))
    .filter((x) => x.packs.length);
}

async function sha256(file) {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

async function split(dir) {
  for (const { model, packs } of androidPacks()) {
    if (!packs[0].bytes) continue;
    const whole = path.join(dir, model.file);
    if (!existsSync(whole)) {
      console.log(`SKIP ${model.id}: ${whole} is not there`);
      continue;
    }
    if (packs.every((p) => existsSync(path.join(dir, p.file)) && statSync(path.join(dir, p.file)).size === p.bytes)) {
      console.log(`OK ${model.id}: its ${packs.length} pieces are already there`);
      continue;
    }
    if ((await sha256(whole)) !== model.sha256) throw new Error(`${whole} is not the file the catalog names`);
    let start = 0;
    for (const p of packs) {
      const out = path.join(dir, p.file);
      await pipeline(createReadStream(whole, { start, end: start + p.bytes - 1 }), createWriteStream(`${out}.tmp`));
      renameSync(`${out}.tmp`, out);
      start += p.bytes;
    }
    console.log(`OK ${model.id}: ${packs.length} pieces of ${model.file}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--split") await split(process.env.INBORN_MODELS_DIR || path.join(repo, ".models"));
  else for (const { packs } of androidPacks()) for (const p of packs) console.log(p.pack);
}
