import { describe, expect, it } from "vitest";
import { compare, comparing, paperLines, type ComparedRow, type ComparedSide, type Comparison } from "../src/recordings";
import drafts from "./fixtures/compare-drafts.json";
import lease from "./fixtures/compare-lease.json";

/* Invented papers. A form feed is a new page. */
const lines = (text: string) => paperLines(text.split("\f"));
const between = (before: string, after: string, options?: { photo?: boolean }): Comparison => compare(lines(before), lines(after), options);

/** The sentence with its changed words in brackets. */
const marked = (side: ComparedSide | null): string | null => {
  if (!side) return null;
  let out = "";
  let at = 0;
  for (const [from, to] of side.marks) {
    out += `${side.text.slice(at, from)}[${side.text.slice(from, to)}]`;
    at = to;
  }
  return out + side.text.slice(at);
};
const shown = ({ rows }: Comparison) => rows.map((r) => [r.kind, marked(r.before), marked(r.after)]);

/** The same text printed again: other line ends, other pages, another header and footer. */
function print(text: string, width: number, rows: number, foot: (page: number, of: number) => string, head?: string): string {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      if (`${line} ${word}`.length > width) {
        out.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    out.push(line);
  }
  const pages: string[][] = [];
  for (let i = 0; i < out.length; i += rows) pages.push(out.slice(i, i + rows));
  return pages.map((page, i) => [...(head ? [head, ""] : []), ...page, "", foot(i + 1, pages.length)].join("\n")).join("\f");
}
const first = (text: string) => print(text, 90, 45, (page) => `Page ${page}`);
const second = (text: string) => print(text, 71, 38, (page, of) => `${page} / ${of}`, "DRAFT 2 - FOR REVIEW ONLY");

/** Every clause from 2 on gets the next number, and what points at it follows. */
const up = (no: string) => no.replace(/^\d+/u, (n) => (Number(n) >= 2 ? String(Number(n) + 1) : n));
const MONTH = "(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|January|February|March|April|May|June|July|August|September|October|November|December)\\b";
const renumber = (text: string) =>
  text
    .replace(new RegExp(`^(\\d+)(\\.\\d+)?(\\.? )(?!${MONTH})`, "gmu"), (_, a: string, b: string | undefined, c: string) => up(a) + (b ?? "") + c)
    .replace(/\b(clauses? |sections? )(\d+(?:\.\d+)?(?:(?:, | and | or | to )\d+(?:\.\d+)?(?![\d%]| (?:days|hours|months|weeks)))*)/giu, (_, word: string, list: string) => word + list.replace(/\d+(?:\.\d+)?/gu, up));

const flat = (s: string) => s.replace(/\s+/gu, " ").trim();
/** How many of the known edits are shown, and how many rows show none of them. */
function score(edits: readonly (readonly string[])[], rows: readonly ComparedRow[], now = (s: string) => s) {
  const used = new Set<number>();
  let found = 0;
  const holds = (side: string, said: string) => !said || side.includes(said) || (side !== "" && said.includes(side));
  for (const [old = "", is = ""] of edits) {
    const at = rows.findIndex((r) => holds(flat(r.before?.text ?? ""), flat(old)) && holds(flat(r.after?.text ?? ""), flat(now(is))));
    if (at < 0) continue;
    found++;
    used.add(at);
  }
  return { found, extra: rows.filter((_, i) => !used.has(i)) };
}

describe("comparing two versions of a paper", () => {
  for (const { id, old, new: now, edits } of drafts) {
    it(`shows every change in the ${id} contract and nothing else`, () => {
      expect(score(edits, between(old, now).rows)).toEqual({ found: edits.length, extra: [] });
    });

    it(`shows the same changes when the new ${id} contract has other pages and headers`, () => {
      expect(score(edits, between(first(old), second(now)).rows)).toEqual({ found: edits.length, extra: [] });
    });

    it(`shows a new clause in the ${id} contract once, though every clause after it has a new number`, () => {
      const clause = "2. Good faith\n2.1 The parties shall deal with each other honestly and shall answer letters without undue delay.\n\n";
      const result = between(first(old), second(renumber(now).replace(/^3\. /mu, `${clause}3. `)));
      const { found, extra } = score(edits, result.rows, renumber);
      expect(found).toBe(edits.length);
      expect(extra.map((r) => [r.kind, r.after?.text])).toEqual([["added", expect.stringContaining("deal with each other honestly")]]);
    });

    it(`finds no difference in the ${id} contract when only its layout or its numbers changed`, () => {
      expect(between(old, print(old, 60, 1e6, () => "")).rows).toEqual([]);
      expect(between(first(old), second(old)).rows).toEqual([]);
      expect(between(old, renumber(old)).rows).toEqual([]);
      expect(between(first(old), second(renumber(old))).rows).toEqual([]);
    });
  }

  it("does not take a word cut at the end of a line, another font's signs or wider spaces for a change", () => {
    const before = "The tenant's liability insur-\nance shall begin on the first day of the “Term”. It covers the well-known risks of the building.";
    const after = "The tenant’s  liability insurance shall begin on the first\nday of the \"Term\".  It covers the well-\nknown risks of the ﬂat building.".replace("ﬂat ", "");
    expect(between(before, after).rows).toEqual([]);
  });

  it("shows only the sentence that changed, not the ones around it", () => {
    const before = "7. Late payment\nThe buyer pays interest on late sums. Interest runs from the due date at 4% a year. The seller sends a reminder first. No other fee is due.";
    expect(shown(between(before, before.replace("4%", "9%")))).toEqual([
      ["changed", "Interest runs from the due date at [4%] a year.", "Interest runs from the due date at [9%] a year."],
    ]);
  });

  it("sets each new sentence beside the old one it came from, never beside its neighbour", () => {
    const before = [
      "a) Copyright: The agent agrees not to copy, translate or take apart the mobile unit or its papers.",
      "b) No rights granted: No provision in this agreement shall be read as a grant to the agent of any right in the mobile unit.",
      "c) Protection: The agent agrees to take any reasonable step to protect the rights of the maker, including notices on any copies of the mobile unit.",
    ].join("\n");
    expect(shown(between(before, before.replace("shall be read", "may be read")))).toEqual([
      ["changed", expect.stringContaining("No provision in this agreement [shall] be read as a grant"), expect.stringContaining("No provision in this agreement [may] be read as a grant")],
    ]);
  });

  it("keeps a sentence whole over the page number of an older print", () => {
    const page = (no: string, text: string) => `${text}\n\n${no}\n\n`;
    const old = page("1", "The team supplies a 1997 car for shows. It has an appearance identical to") + page("2", "that of the race car, with the same paint and the same seats. The sponsor pays for") + page("3", "the transport of the car to each town. The driver answers for") + "the keys of the car at all times.";
    const now = old.replace(/\n\n\d\n\n/gu, " ").replace("1997", "2003").replace("same seats", "same doors");
    expect(shown(between(old, now))).toEqual([
      ["changed", "The team supplies a [1997] car for shows.", "The team supplies a [2003] car for shows."],
      ["changed", expect.stringMatching(/^It has an appearance identical to .*that of the race car, with the same paint and the same \[seats\]\.$/u), "It has an appearance identical to that of the race car, with the same paint and the same [doors]."],
    ]);
  });

  it("gives a bare figure the words it belongs to", () => {
    const before = "Schedule of fees\n\nMonthly fee for the cleaning of the offices\n\n1,250\n\nYearly fee for the windows and the roof\n\n900";
    const [row, ...rest] = between(before, before.replace("1,250", "1,450")).rows;
    expect(rest).toEqual([]);
    expect(marked(row!.before)).toBe("Monthly fee for the cleaning of the offices [1,250]");
    expect(marked(row!.after)).toBe("Monthly fee for the cleaning of the offices [1,450]");
  });

  it("shows a date that changed at the start of a row", () => {
    const before = "The keys are handed over in the hall on\n12 March 2027 at noon, and the meter is read on that day.";
    expect(shown(between(before, before.replace("12 March", "15 March")))[0]![2]).toContain("[15] March 2027");
  });

  it("shows a comma that moved, but not between a photo and a file, where it can be misread", () => {
    const before = "The tenant shall pay, when asked, the rent and the bill to the landlord.";
    const after = "The tenant shall pay when asked, the rent and the bill to the landlord.";
    expect(shown(between(before, after))).toEqual([["changed", "The tenant shall [pay,] when asked, the rent and the bill to the landlord.", "The tenant shall [pay] when asked, the rent and the bill to the landlord."]]);
    expect(between(before, after, { photo: true }).rows).toEqual([]);
  });

  it("says a clause moved, and marks what changed in it on the way", () => {
    const [a, b, c, d] = [
      "The supplier delivers the goods to the store in the harbour on the first Monday of the month.",
      "The buyer may return any faulty goods within ten days and gets the full price back.",
      "Neither party answers for a delay that a storm or a strike has caused.",
      "Letters go to the address at the top of this agreement.",
    ];
    const { rows } = between([a, b, c, d].join("\n\n"), [a, c, d, b!.replace("ten", "five")].join("\n\n"));
    expect(rows.map((r) => [r.kind, marked(r.before), marked(r.after)])).toEqual([
      ["moved", "The buyer may return any faulty goods within [ten] days and gets the full price back.", "The buyer may return any faulty goods within [five] days and gets the full price back."],
    ]);
  });

  it("shows a clause that points somewhere else, and stays quiet when it only follows the new numbers", () => {
    const { rows, renumbered } = between(lease.en.old, lease.en.new);
    expect(rows.some((r) => r.after?.text.includes("applies when the lease ends"))).toBe(false);
    expect(renumbered).toEqual([{ before: "3", after: "4" }, { before: "4", after: "5" }, { before: "5", after: "6" }]);
    const other = between(lease.en.old, lease.en.old.replace("Clause 3 applies", "Clause 2 applies"));
    expect(shown(other)).toEqual([["changed", "Clause [3] applies when the lease ends.", "Clause [2] applies when the lease ends."]]);
  });

  it("says on which page and line each side stands", () => {
    const pages = ["The first page is about the parties.\nThey live in one town.", "The rent is 900 a month.\nIt is due on Monday.", "The lease ends in June."];
    const before = lines(pages.join("\f"));
    const after = lines(["A new cover page was added here, with a drawing of the house.", ...pages].join("\f").replace("900", "950"));
    const row = compare(before, after).rows.find((r) => r.kind === "changed")!;
    expect([row.before!.page, row.after!.page]).toEqual([2, 3]);
    expect(before.find((l) => l.no === row.before!.line)!.text).toContain("900");
    expect(after.find((l) => l.no === row.after!.line)!.text).toContain("950");
  });

  it("knows two papers that have nothing in common, and still compares them", () => {
    const other = between(drafts[0]!.old, drafts[1]!.old);
    expect(other.alike).toBe(false);
    expect(other.rows.length).toBeGreaterThan(0);
    expect(between(drafts[0]!.old, drafts[0]!.new).alike).toBe(true);
  });

  it("takes an empty paper", () => {
    expect(compare([], []).rows).toEqual([]);
    expect(compare([], lines("The rent is 900 a month.")).rows.map((r) => r.kind)).toEqual(["added"]);
    expect(compare(lines("The rent is 900 a month."), []).rows.map((r) => r.kind)).toEqual(["removed"]);
  });

  it("works through a contract of 60 pages in short steps", () => {
    const long = Array.from({ length: 60 }, (_, page) => Array.from({ length: 28 }, (_, i) => `${page + 1}.${i + 1} The party named in row ${page * 28 + i} keeps its papers for ${(page * i) % 90} days and pays ${page + i * 7} for each copy the other one asks for.`).join("\n"));
    const now = long.map((p, page) => (page % 6 === 3 ? p.replace("keeps its papers", "destroys its papers") : p));
    /* Processor time: what else runs on the machine does not count. */
    const started = process.cpuUsage();
    const steps = comparing(paperLines(long), paperLines(now));
    let result = steps.next();
    let count = 0;
    while (!result.done) {
      count++;
      result = steps.next();
    }
    expect(result.value.rows).toHaveLength(10);
    expect(count).toBeGreaterThan(5);
    expect(process.cpuUsage(started).user / 1000).toBeLessThan(5000);
  });
});

describe("a new version of a lease in each language of the app", () => {
  const sees: Record<keyof typeof lease, [string | null, string][]> = {
    en: [["The rent is [1,250] euros a month.", "The rent is [1,350] euros a month."], [null, "3. Insurance The tenant takes out liability insurance before moving in."], ["The landlord returns it within [30] days.", "The landlord returns it within [60] days."], ["The landlord may [not] refuse without a reason.", "The landlord may refuse without a reason."]],
    de: [["Die Miete beträgt [1.250,00] Euro im Monat.", "Die Miete beträgt [1.350,00] Euro im Monat."], [null, "3. Versicherung Der Mieter schließt vor dem Einzug eine Haftpflichtversicherung ab."], ["Der Vermieter zahlt sie binnen [30] Tagen zurück.", "Der Vermieter zahlt sie binnen [60] Tagen zurück."], ["Der Vermieter darf dies [nicht] ohne Grund ablehnen.", "Der Vermieter darf dies ohne Grund ablehnen."]],
    fr: [["Le loyer est de [1 250] euros par mois.", "Le loyer est de [1 350] euros par mois."], [null, "Article 3 - Assurance Le locataire souscrit une assurance avant d'entrer dans les lieux."], ["Le bailleur le restitue sous [30] jours.", "Le bailleur le restitue sous [60] jours."], ["Le bailleur [ne] peut [pas] s'y opposer sans motif.", "Le bailleur peut s'y opposer sans motif."]],
    es: [["La renta es de [1.250] euros al mes.", "La renta es de [1.350] euros al mes."], [null, "Cláusula 3. Seguro El arrendatario contrata un seguro antes de entrar en la vivienda."], ["El arrendador la devuelve en [30] días.", "El arrendador la devuelve en [60] días."], ["El arrendador [no] puede negarse sin motivo.", "El arrendador puede negarse sin motivo."]],
    "pt-BR": [["O aluguel é de R$ [1.250,00] por mês.", "O aluguel é de R$ [1.350,00] por mês."], [null, "Cláusula 3ª - Seguro O locatário contrata um seguro antes de entrar no imóvel."], ["O locador a devolve em [30] dias.", "O locador a devolve em [60] dias."], ["O locador [não] pode recusar sem motivo.", "O locador pode recusar sem motivo."]],
    ja: [["賃料は月額[125,000]円とする。", "賃料は月額[135,000]円とする。"], [null, "第3条（保険） 乙は入居の前に損害保険に加入する。"], ["甲は[30]日以内に返還する。", "甲は[60]日以内に返還する。"], ["甲は理由なく拒むことができ[ない]。", "甲は理由なく拒むことができ[る]。"]],
    ko: [["차임은 월 [1,250,000]원으로 한다.", "차임은 월 [1,350,000]원으로 한다."], [null, "제3조 (보험) 임차인은 입주하기 전에 손해보험에 가입한다."], ["임대인은 [30]일 안에 돌려준다.", "임대인은 [60]일 안에 돌려준다."], ["임대인은 이유 없이 거절할 수 [없다].", "임대인은 이유 없이 거절할 수 [있다]."]],
    "zh-Hant": [["租金每月[25,000]元。", "租金每月[26,000]元。"], [null, "第三條（保險） 承租人應於入住前投保責任險。"], ["出租人應於[30]日內返還。", "出租人應於[60]日內返還。"], ["出租人[不]得無故拒絕。", "出租人得無故拒絕。"]],
  };
  for (const [language, { old, new: now }] of Object.entries(lease)) {
    it(`shows the four changes in ${language}, and the new clause numbers apart from them`, () => {
      const result = between(old, now);
      expect(result.rows.map((r) => [marked(r.before), marked(r.after)])).toEqual(sees[language as keyof typeof lease]);
      expect(result.renumbered).toHaveLength(3);
      expect(between(old, print(old, 24, 9, (page) => `${page}`)).rows).toEqual([]);
    });
  }
});
