// Runs a walk of design/store/walk on an iPhone simulator:  DEVICE=<booted> APP=<Inborn.app> node run.mjs tour en
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
registerHooks({
  resolve: (what, context, next) => (/^\.\/(kit|real)\.mjs$/.test(what) ? { url: pathToFileURL(join(here, what)).href, shortCircuit: true } : next(what, context)),
});
process.env.PATH = `${join(here, "bin")}:${process.env.PATH}`;
const own = join(here, `${process.argv[2]}.mjs`);
await import(pathToFileURL(existsSync(own) ? own : join(here, "../../../../design/store/walk", `${process.argv[2]}.mjs`)).href);
