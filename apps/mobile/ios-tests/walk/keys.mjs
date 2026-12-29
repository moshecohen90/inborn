// Closes a line's editor and shows the document at once: does the document's own sheet still sit at the bottom?
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { OUT, act, faults, go, hold, launch, log, name, pause, prefs, press, put, run, setUp, shot, sleep, touch, wait } from "./kit.mjs";

await setUp();
put("prefs.json", prefs("light"));
await launch();
await sleep(2500);
const first = await run("home", [wait("home", 60000), pause(2500), { op: "dump" }], "light");
const ids = (first?.steps.at(-1)?.nodes ?? []).map((n) => /^item-(.{6,})$/.exec(n.testID)?.[1]).filter(Boolean).filter((v) => !["menu", "title", "folder", "delete", "rename"].includes(v));
const [law] = ids.slice(-2);
log("items", ids.join(" "));
await run("open", [go(`item/${law}`), wait("item"), pause(1500), press("doc-base"), pause(900)], "light");
for (const gap of [0, 0, 80, 160, 240, 320, 420, 0]) {
  const label = `gap-${gap}-${Math.round(performance.now())}`;
  await run(label, [
    hold("line-2"), wait("line-edit"), pause(1500), press("line-edit-close"), ...(gap ? [pause(gap)] : []), press("doc-attendance"),
    pause(2000), act(() => touch.hold(/^form-.{8,}$/, 1)), pause(1200), shot(label), press("form-menu-close"), pause(800), press("doc-base"), pause(900),
  ], "light");
}
writeFileSync(join(OUT, `${name}-faults.txt`), faults.join("\n"));
for (const f of faults) log("FAULT", f);
