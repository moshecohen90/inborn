import { describe, expect, it } from "vitest";
import { compactGrammar } from "../src/llm/grammar";
import { FORMS, formOf, keepsFacts, placeDictation, placeSchema, plainTidy, readForm, talkFormSchema, tidyLines, titleFrom, writeTalkForm, type RecordingForm, type TranscriptLine } from "../src/recordings";

const lines = (...texts: string[]): TranscriptLine[] => texts.map((text, i) => ({ no: i + 1, startMs: i * 5000, endMs: i * 5000 + 4000, text }));
const whole = (ls: TranscriptLine[]) => ls.map((l) => ({ no: l.no, text: l.text }));

describe("plainTidy", () => {
  it("takes out sounds that are never words, in the language that was spoken", () => {
    expect(plainTidy("Um, the tenant, uh, paid the the deposit.", "en")).toBe("The tenant, paid the deposit.");
    expect(plainTidy("Ähm, um zehn Uhr kam er.", "de")).toBe("Um zehn Uhr kam er.");
    expect(plainTidy("Um paciente de 40 anos.", "pt-BR")).toBe("Um paciente de 40 anos.");
    expect(plainTidy("えーと、血圧は130です。", "ja")).toBe("血圧は130です。");
  });
  it("leaves a clean line and a language it does not know as they are", () => {
    expect(plainTidy("Blood pressure 130 over 80.", "en")).toBe("Blood pressure 130 over 80.");
    expect(plainTidy("um tja", null)).toBe("um tja");
  });
  it("drops a line that is only a layout command", () => {
    expect(plainTidy("New paragraph.", "en")).toBe("");
    expect(plainTidy("Neuer Absatz.", "de")).toBe("");
  });
});

describe("keepsFacts", () => {
  it("refuses a number nobody spoke, and one that went missing", () => {
    expect(keepsFacts("Amlodipine 5 milligrams daily.", "Amlodipine 10 milligrams daily.", false)).toBe(false);
    expect(keepsFacts("Amlodipine 5 milligrams daily, comma, 30 tablets.", "Amlodipine 5 milligrams daily, tablets.", false)).toBe(false);
    expect(keepsFacts("Amlodipine 10, no sorry, 5 milligrams daily.", "Amlodipine 5 milligrams daily.", true)).toBe(true);
  });
  it("refuses a statement turned round", () => {
    expect(keepsFacts("No fever comma no chest pain.", "No fever, chest pain.", false, "en")).toBe(false);
    expect(keepsFacts("Kein Fieber Komma keine Schmerzen.", "Kein Fieber, keine Schmerzen.", false, "de")).toBe(true);
    expect(keepsFacts("患者沒有發燒逗號有咳嗽。", "患者有發燒，有咳嗽。", false, "zh-Hant")).toBe(false);
  });
  it("refuses words that were never said and a line cut to half", () => {
    expect(keepsFacts("The knee is swollen comma warm.", "The knee is swollen, warm, probably infected.", false)).toBe(false);
    expect(keepsFacts("The landlord refused the repair comma twice comma in writing.", "The landlord refused.", false)).toBe(false);
  });
});

describe("tidyLines", () => {
  const said = lines("Um, the patient takes ten, no sorry, five milligrams.", "She sleeps well.", "The wound is dry comma clean.");
  it("asks a model only about lines that need one, and marks what the speaker took back", async () => {
    const asked: string[] = [];
    const out = await tidyLines(said, {
      language: "en",
      complete: async (m) => {
        asked.push(m[1]!.content as string);
        return JSON.stringify({ 1: "The patient takes five milligrams.", 2: "She sleeps well.", 3: "The wound is dry, clean." });
      },
    });
    expect(asked).toHaveLength(1);
    expect(out).toEqual([{ no: 1, text: "The patient takes five milligrams.", check: true }, { no: 2, text: "She sleeps well." }, { no: 3, text: "The wound is dry, clean." }]);
  });
  it("asks nothing when code can do it alone", async () => {
    const out = await tidyLines(lines("Uh, he left at nine.", "New paragraph."), { language: "en", complete: () => Promise.reject(new Error("not needed")) });
    expect(out).toEqual([{ no: 1, text: "He left at nine." }, { no: 2, text: "" }]);
  });
  it("marks a correction the model could not carry out", async () => {
    const out = await tidyLines(lines("Give ten, no sorry, five milligrams."), { language: "en", complete: async () => "" });
    expect(out).toEqual([{ no: 1, text: "Give ten, no sorry, five milligrams.", check: true }]);
  });
  it("leaves a line somebody put right alone", async () => {
    const out = await tidyLines([{ ...lines("Give ten, no sorry, five milligrams.")[0]!, clean: "Give 5 mg.", edited: true }], { language: "en", complete: async () => '{"1":"Give five milligrams."}' });
    expect(out).toEqual([{ no: 1, text: "Give 5 mg." }]);
  });
  it("keeps the speaker's own words when the model changes a fact", async () => {
    const out = await tidyLines(lines("Give 5 milligrams comma twice daily."), { language: "en", complete: async () => '{"1":"Give 50 milligrams, twice daily."}' });
    expect(out![0]!.text).toBe("Give 5 milligrams comma twice daily.");
  });
});

describe("titleFrom", () => {
  const clean = (...texts: string[]) => texts.map((text, i) => ({ no: i + 1, text }));
  it("calls a dictation by its first sentence that says something", () => {
    expect(titleFrom(clean("", "OK.", "Meeting with the tenant about the boiler. He was late."))).toBe("Meeting with the tenant about the boiler");
    expect(titleFrom(clean("Mrs Alvarez came in today because of a swollen left knee that started two weeks ago."))).toBe("Mrs Alvarez came in today because of a swollen left…");
    expect(titleFrom(clean("昨日より右膝の痛みがあり、階段の昇り降りで特に強くなるとのことで来院された患者さんです。")).length).toBeLessThanOrEqual(29);
    expect(titleFrom([])).toBe("");
  });
});

describe("placeDictation", () => {
  const form = formOf("visit")!;
  const said = lines("Plan: start Amlodipine 5 milligrams.", "She has had headaches for two weeks.", "Blood pressure 160 over 95.", "OK.", "Her sister moved to Leeds in 2024.");
  it("sorts the speaker's own sentences and loses none of them", async () => {
    const out = await placeDictation(form, said, whole(said), {
      language: "en",
      complete: async () => JSON.stringify({ 1: "plan", 2: "subjective", 3: "objective", 4: "other", 5: "other", title: "Headaches and blood pressure" }),
    });
    expect(out!.title).toBe("Headaches and blood pressure");
    expect(out!.items.map((i) => [i.section, i.lines[0]])).toEqual([["subjective", 2], ["objective", 3], ["plan", 1], ["other", 5]]);
    expect(out!.items[2]!.text).toBe(said[0]!.text);
  });
  it("shows what could not be placed instead of dropping it", async () => {
    const out = await placeDictation(form, said, whole(said), { language: "en", complete: async () => '{"2":"subjective"}' });
    expect(out!.items.map((i) => i.lines[0])).toEqual([2, 1, 3, 5]);
  });
  it("is still a document when nothing in it could be placed", async () => {
    const out = await placeDictation(form, said, whole(said), { language: "en", complete: async () => '{"1":"other","2":"other","3":"other","4":"other","5":"other","title":"Headaches"}' });
    expect(out!.items.map((i) => i.section)).toEqual(["other", "other", "other", "other"]);
  });
  it("gives nothing when the model gave nothing", async () => {
    expect(await placeDictation(form, said, whole(said), { language: "en", complete: async () => "" })).toBeNull();
  });
  it("tells a long dictation's later stretches where the one before ended", async () => {
    const long = lines(...Array.from({ length: 70 }, (_, i) => `Sentence number ${i + 1} about the lease and the rent.`));
    const asked: string[] = [];
    const out = await placeDictation(formOf("attendance")!, long, whole(long), {
      language: "en",
      complete: async (m, schema) => {
        asked.push(m[0]!.content as string);
        return JSON.stringify(Object.fromEntries((schema.required as string[]).map((k) => [k, k === "title" ? "Lease and rent" : "facts"])));
      },
    });
    expect([asked.length, asked[0]!.includes("title"), asked[1]!.includes("The line before these was in facts.")]).toEqual([2, true, true]);
    expect(out!.items).toHaveLength(70);
  });
});

describe("writeTalkForm", () => {
  it("ties every sentence to its line and never shows a number nobody said", async () => {
    const said = lines("The rent went up to 1250 euros in March.", "I told him he can object within two months.", "Lovely weather today.");
    const out = await writeTalkForm(formOf("attendance")!, said, {
      language: "en",
      complete: async () =>
        JSON.stringify({
          items: [
            { section: "advice", text: "He can object within two months.", line: 2 },
            { section: "facts", text: "The rent went up to 1250 euros in March.", line: 1 },
            { section: "facts", text: "The rent went up to 1350 euros in March.", line: 1 },
            { section: "facts", text: "He pays 990 euros rent, up since March.", line: 1 },
            { section: "actions", text: "Book a flight to Rome.", line: 3 },
            { section: "nonsense", text: "The rent went up.", line: 1 },
          ],
        }),
    });
    expect(out!.items.map((i) => [i.section, i.text, i.check ?? false])).toEqual([
      ["facts", "The rent went up to 1250 euros in March.", false],
      ["advice", "He can object within two months.", false],
    ]);
  });
  it("gives the speaker's own words where the model's number was not heard", async () => {
    const said = lines("So we keep you on ten milligrams of lisinopril.", "Come back in 6 weeks.");
    const visit = (text: string, line: number, language = "en") =>
      writeTalkForm(formOf("visit")!, said, { language, complete: async () => JSON.stringify({ items: [{ section: "plan", text, line }] }) });
    expect((await visit("Continue lisinopril 20 milligrams.", 1))!.items).toEqual([{ section: "plan", text: "“So we keep you on ten milligrams of lisinopril.”", lines: [1], check: true }]);
    expect((await visit("Come back in 8 weeks.", 2))!.items).toEqual([{ section: "plan", text: "“Come back in 6 weeks.”", lines: [2], check: true }]);
    expect((await visit("Come back in 6 weeks.", 2))!.items).toEqual([{ section: "plan", text: "Come back in 6 weeks.", lines: [2] }]);
  });
});

describe("a form as it is read", () => {
  const stored = (items: RecordingForm["items"]): RecordingForm => ({ recordingId: "a", form: "visit", items, modelId: "writer", createdAt: 1, coveredMs: 1 });
  it("has nothing in it when nothing said belongs there", async () => {
    expect(await writeTalkForm(formOf("visit")!, lines("Lovely weather."), { language: "en", complete: async () => '{"items":[]}' })).toEqual({ title: "", items: [] });
  });
  it("shows a dictated line as it stands now, and drops one that was taken back", () => {
    const [a, b, c] = lines("ten no five", "gone", "as heard");
    const form = stored([{ id: "1", section: "plan", text: "", lines: [1] }, { id: "2", section: "plan", text: "", lines: [2] }, { id: "3", section: "plan", text: "", lines: [3] }, { id: "4", section: "plan", text: "Written by a model.", lines: [1] }]);
    const read = readForm(form, [{ ...a!, clean: "Five.", check: true }, { ...b!, clean: "" }, c!]);
    expect(read.items).toEqual([{ id: "1", section: "plan", text: "Five.", lines: [1], check: true }, { id: "3", section: "plan", text: "as heard", lines: [3] }, { id: "4", section: "plan", text: "Written by a model.", lines: [1] }]);
  });
});

it("every form has sections of its own, and none is called like the place for the rest", () => {
  for (const f of FORMS) expect(new Set([...f.sections.map((s) => s.id), "other"]).size).toBe(f.sections.length + 1);
});

describe("the forms' answers as a grammar", () => {
  const said = lines("One.", "Two.");
  it("asks for one section per line, by the line's own number", () => {
    const g = compactGrammar(placeSchema(said, formOf("client")!, true));
    expect(g).toContain(String.raw`"\"1\": "`);
    expect(g).toContain(String.raw`", \"title\": "`);
    for (const s of formOf("client")!.sections) expect(g).toContain(`"\\"${s.id}\\""`);
    /* A rule's name in the grammar may hold only letters, digits and dashes. */
    for (const rule of g.split("\n")) expect(rule).toMatch(/^[a-zA-Z0-9-]+ ::= \S/);
  });
  it("lets a conversation's form name only its own lines", () => {
    const g = compactGrammar(talkFormSchema(said, formOf("visit")!));
    expect(g).toContain('root-items-item-line ::= "1" | "2"');
  });
});
