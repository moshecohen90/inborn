import { cleanByCode, formOf, type Form, type Recording } from "@inborn/core";
import type { Example, Sample } from "../../recordings/service";

type Group = Form["group"];

const groupOf = (row: Recording): Group | null => (row.origin === "sample" && row.forms[0] ? (formOf(row.forms[0])?.group ?? null) : null);

/** The example of the chosen profession before the other one; everything else stays where it is. */
export function leadFirst(rows: readonly Recording[], leads: Group | null): Recording[] {
  const samples = rows.filter((r) => r.origin === "sample");
  const ordered = [...samples.filter((r) => groupOf(r) === leads), ...samples.filter((r) => groupOf(r) !== leads)];
  return rows.map((r) => (r.origin === "sample" ? ordered.shift()! : r));
}

/** One for each profession, or nothing: the first screen offers both. */
export function byProfession(samples: readonly Sample[]): Record<Group, Sample> | null {
  const law = samples.find((s) => groupOf(s.row) === "law");
  const medicine = samples.find((s) => groupOf(s.row) === "medicine");
  return law && medicine ? { law, medicine } : null;
}

/** One sentence as it was said, and what the app itself writes of it. */
export function openingOf({ lines, items, language, opening }: Example) {
  const said = lines.filter((l) => opening.lines.includes(l.no));
  const joint = /^(ja|zh)/.test(language) ? "" : " ";
  const [before = "", after = ""] = said.map((l) => l.text).join(joint).split(opening.dropped);
  const clean = cleanByCode(said, language);
  return {
    before,
    dropped: opening.dropped,
    after,
    written: clean.map((l) => l.text).filter(Boolean).join(joint),
    check: clean.some((l) => l.check),
    section: items.find((i) => i.lines.includes(opening.lines[0]!))?.section ?? null,
    startMs: said[0]!.startMs,
    endMs: said.at(-1)!.endMs,
  };
}
