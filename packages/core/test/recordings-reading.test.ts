import { describe, expect, it } from "vitest";
import { askPlan, readAnswer, type AskSource } from "../src/recordings/ask";
import { pageAt, pageSource, paperLines } from "../src/recordings/paper";
import { findOnPage } from "../src/recordings/findOnPage";
import type { RecordingPaper } from "../src/recordings/types";
import { asPrinted, joinRows, type TextPiece } from "../src/recordings/joinRows";
import pages from "./fixtures/join-rows.json";

const line = (no: number, text: string) => ({ no, startMs: no * 5000, endMs: no * 5000 + 4000, text });

describe("tables on a photographed page", () => {
  const all = pages as { name: string; rows: string[][]; pieces: TextPiece[] }[];
  for (const page of all.filter((p) => p.rows.length)) {
    it(`keeps every row of its own: ${page.name}`, () => {
      const lines = paperLines([joinRows(page.pieces)]).map((l) => l.text);
      for (const row of page.rows) {
        const [name, second] = row.filter(Boolean) as [string, string];
        const mine = lines.find((l) => l.toLowerCase().startsWith(name.toLowerCase()));
        expect(mine, name).toContain(second);
        for (const other of page.rows) if (other !== row) expect(mine).not.toContain(other[0]);
      }
    });
  }
  it("leaves two columns of running text, and a page without a table, as they were read", () => {
    const columns = all.find((p) => p.name.startsWith("two columns"))!.pieces;
    expect(joinRows(columns, "as read")).toBe("as read");
    expect(joinRows([{ text: "Dear Ms Novak,", x: 0.1, y: 0.1, width: 0.2, height: 0.015 }], "as read")).toBe("as read");
  });
  it("does not take a date on the right and an address on the left for a page that leans", () => {
    const letter = all.find((p) => p.name.startsWith("a letter"))!.pieces;
    expect(joinRows(letter).split("\n").filter(Boolean)).toEqual(letter.map((p) => p.text));
  });
  const read = (text: string) => paperLines([joinRows([{ text: "", x: 0, y: 0, width: 1, height: 0.02 }], text)]).map((l) => l.text);
  it("closes the blank lines the reader left inside a sentence", () => {
    expect(read("Dear Ms Carter,\n\nIhave looked over the flat after you moved out. I am\n\nkeeping the deposit of £1,050 for the following:\n\nProfessional cleaning: £720.00\nReplacement blind, bedroom: £330.00\n\nIf you do not agree, please write to me by 30 November\n2026.\n\nYours sincerely,\nPeter Marsh")).toEqual([
      "Dear Ms Carter,",
      "I have looked over the flat after you moved out.",
      "I am keeping the deposit of £1,050 for the following:",
      "Professional cleaning: £720.00",
      "Replacement blind, bedroom: £330.00",
      "If you do not agree, please write to me by 30 November 2026.",
      "Yours sincerely,",
      "Peter Marsh",
    ]);
  });
  it("keeps every medicine of a list on its own", () => {
    const list = ["amlodipine 5 mg once daily", "bisoprolol 2.5 mg once daily", "atorvastatin 20 mg at night"];
    expect(read(list.join("\n\n"))).toEqual(list);
    const note = "Please take these medicines until we see you again in the clinic:";
    expect(read([note, ...list].join("\n\n"))).toEqual([note, ...list]);
  });
  it("keeps the subject of a letter apart from the salutation under it", () => {
    expect(read("Kündigung Ihres Arbeitsverhältnisses\nSehr geehrte Frau Krüger,\n\nhiermit kündigen wir Ihr Arbeitsverhältnis aus\nbetriebsbedingten Gründen fristgerecht zum 28. Februar\n2027.").slice(0, 2)).toEqual(["Kündigung Ihres Arbeitsverhältnisses", "Sehr geehrte Frau Krüger,"]);
  });
});

describe("sums and dates beside Korean, Japanese and Chinese print", () => {
  const read = asPrinted;

  it("gives a Japanese sum its 円 back, and a date its 日", () => {
    expect(read("居間のクロス交換 : 104,000円\n洋室のクロス交換 : 66,0004")).toBe("居間のクロス交換 : 104,000円\n洋室のクロス交換 : 66,000円");
    expect(read("2026年10月14晶\n佐藤 様")).toBe("2026年10月14日\n佐藤 様");
    expect(read("血小板 154,000、10月14日に3目 のうち1,0045 と")).toBe("血小板 154,000、10月14日に3目 のうち1,0045 と");
    expect(read("Account 66,0004")).toBe("Account 66,0004");
  });

  it("gives a sum its comma back, and leaves a dose alone", () => {
    expect(read("壁紙の張り替え 104.000円、寝室 66.000 円")).toBe("壁紙の張り替え 104,000円、寝室 66,000 円");
    expect(read("押金 1.036.000 元")).toBe("押金 1,036,000 元");
    expect(read("보증금 3.000만 원")).toBe("보증금 3,000만 원");
    expect(read("カルベジロール 3.125 mg、体温 36.500度、0.500円")).toBe("カルベジロール 3.125 mg、体温 36.500度、0.500円");
  });

  it.each(["1ドル=158.325円", "1ドル = 158.325 円", "為替レートは158.325円", "1台当たり12.500円", "kWh당 120.500원", "환율 1.432원", "匯率為31.250元", "每股31.250元"])("leaves the decimals of a rate: %s", (rate) => {
    expect(read(rate)).toBe(rate);
  });

  it("changes nothing in a text that was typed", () => {
    expect(joinRows([], "보증금 3.125만 원")).toBe("보증금 3.125만 원");
  });

  it("gives a Korean date its year sign back", () => {
    expect(read("2026411월9일, 202414 9월15일, 202611월9일, 2027 1월 15일")).toBe("2026년 11월9일, 2024년 9월15일, 2026년 11월9일, 2027년 1월 15일");
    expect(read("2026년 11월 9일, 2026.11.9, 02-2026-1234")).toBe("2026년 11월 9일, 2026.11.9, 02-2026-1234");
  });
});

describe("a line on the picture of its page", () => {
  const all = pages as { name: string; rows: string[][]; pieces: TextPiece[] }[];
  const piece = (text: string, y: number, x = 0.1): TextPiece => ({ text, x, y, width: 0.35, height: 0.02 });

  it("finds each row of a photographed table by its own cells", () => {
    let rows = 0;
    for (const page of all.filter((p) => p.rows.length)) {
      const lines = paperLines([joinRows(page.pieces)]).map((l) => l.text);
      for (const row of page.rows) {
        const i = lines.findIndex((l) => l.toLowerCase().startsWith(row[0]!.toLowerCase()));
        const found = findOnPage(lines, i, page.pieces);
        expect(found.some((p) => p.text.toLowerCase().includes(row[0]!.toLowerCase().split(" ")[0]!)), `${page.name}: ${row[0]}`).toBe(true);
        const middles = found.map((p) => p.y + p.height / 2);
        expect(Math.max(...middles) - Math.min(...middles), `${page.name}: ${row[0]}`).toBeLessThan(0.09);
        rows++;
      }
    }
    expect(rows).toBeGreaterThan(10);
  });

  it("covers the printed lines a sentence runs over, and only those", () => {
    const read = [piece("Dear Ms Novak,", 0.1), piece("Your appeal was heard on 4 May. The court has sus-", 0.2), piece("pended the order until 12 June and asks both sides", 0.23), piece("for their papers. Yours sincerely,", 0.26)];
    const lines = paperLines([read.map((p) => p.text).join("\n")]).map((l) => l.text);
    const i = lines.findIndex((l) => l.startsWith("The court"));
    expect(findOnPage(lines, i, read)).toEqual(read.slice(1));
    expect(findOnPage(lines, 0, read)).toEqual([read[0]]);
  });

  it("takes the fourth of four equal lines for the fourth, and reads Japanese by the character", () => {
    const read = ["Ramipril", "1 tablet", "Bisoprolol", "1 tablet", "Atorvastatin", "1 tablet", "Aspirin", "1 tablet"].map((t, i) => piece(t, 0.1 + i * 0.05));
    expect(findOnPage(read.map((p) => p.text), 7, read)).toEqual([read[7]]);
    expect(findOnPage(read.map((p) => p.text), 1, read)).toEqual([read[1]]);
    const ja = [piece("診療情報提供書", 0.1), piece("血圧は安定しています。次回は", 0.2), piece("六月に来院してください。", 0.24)];
    expect(findOnPage(["診療情報提供書", "血圧は安定しています。", "次回は六月に来院してください。"], 2, ja)).toEqual([ja[1], ja[2]]);
  });

  it("says nothing when the line is not on the page", () => {
    expect(findOnPage(["The rent is due in March."], 0, [piece("Dear Ms Novak,", 0.1), piece("Your appeal was heard.", 0.2)])).toEqual([]);
    expect(findOnPage(["The rent is due."], 0, [])).toEqual([]);
    expect(findOnPage(["***"], 0, [piece("Dear Ms Novak,", 0.1)])).toEqual([]);
  });

  it("knows which file a page was read from", () => {
    const paper = (id: string, kind: RecordingPaper["kind"], firstPage: number, count: number): RecordingPaper => ({ id, recordingId: "r", kind, name: id, file: id, firstPage, pages: count, addedAt: 1 });
    const papers = [paper("a", "photo", 1, 1), paper("b", "pdf", 2, 3), paper("c", "file", 5, 1)];
    const at = (page: number) => { const s = pageSource(papers, page); return s && [s.paper.id, s.index]; };
    expect([1, 2, 4, 5, 6].map(at)).toEqual([["a", 0], ["b", 0], ["b", 2], null, null]);
    expect(pageAt(paperLines(["One.", "Two."])[1]!.startMs)).toBe(2);
  });
});

describe("a question about a long recording", () => {
  const talk = Array.from({ length: 400 }, (_, i) =>
    line(i + 1, `Filler sentence number ${i + 1} says nothing in particular about anything here.`),
  );
  talk[299] = line(300, "Marta sends the drawings to the printer on Friday.");
  const source = (notes?: AskSource["notes"]): AskSource => ({
    recordingId: "r",
    title: "Team",
    when: "today",
    lines: talk,
    notes,
  });
  it("reads the lines its notes stand on when the words do not match", () => {
    const notes = { items: [{ kind: "task", lines: [300] }] } as AskSource["notes"];
    const refs = askPlan("What do I have to do now?", [source(notes)], "en")!.refs;
    expect(refs.some((l) => l.no === 300)).toBe(true);
  });
  it("keeps the line of a date the model wrote with spaces", () => {
    const line = { no: 11, startMs: 0, endMs: 0, recordingId: "p", text: "이 결정에 이의가 있으면 2026년 11월 11일까지 서면으로 제출해 주십시오." };
    expect(readAnswer("2026 년 11 월 11 일까지 낼 수 있습니다 [1].", [line]).sources).toEqual([line]);
  });
  it("finds the lines behind an answer the model wrote without markers", () => {
    const letter = ["Your deposit, 18 Mill Lane", "I am keeping the deposit of £1,050 for the following:", "Professional cleaning: £720.00", "Replacement blind, bedroom: £330.00", "If you do not agree, please write to me by 30 November 2026."].map((text, i) => ({ no: i + 1, startMs: 0, endMs: 0, recordingId: "p", text }));
    const behind = (reply: string) => readAnswer(reply, letter).sources.map((l) => l.no);
    expect(behind("He is keeping the deposit for professional cleaning and replacement blind. The professional cleaning costs £720.00 and the replacement blind costs £330.00.")).toEqual([3, 4]);
    expect(behind("The document does not say when the deposit was paid.")).toEqual([]);
    expect(behind("The cleaning cost £900.00.")).toEqual([]);
  });
  it("never shows a line that says otherwise behind an answer without markers", () => {
    const lines = ["Professional cleaning on 3 May: £720.00", "Appointment 14 March at 11:00 is cancelled", "Next appointment 14 March at 9:30"].map((text, i) => ({ no: i + 1, startMs: 0, endMs: 0, recordingId: "p", text }));
    const behind = (reply: string) => readAnswer(reply, lines).sources.map((l) => l.no);
    expect(behind("The professional cleaning on 3 May cost £900.")).toEqual([]);
    expect(behind("The next appointment is on 14 March at 9:30.")).toEqual([3]);
  });
  it("drops a line number that was cut off", () => {
    const answer = readAnswer("Marta sends the drawings on Friday [1]. The printer needs them. [1", [
      { ...talk[299]!, recordingId: "r" },
    ]);
    expect(answer.text).not.toMatch(/\[/);
  });
});
