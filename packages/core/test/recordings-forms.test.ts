import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compactGrammar } from "../src/llm/grammar";
import { cleanByCode, cleanLines, FORMS, formOf, lineKey, paragraphs, placeByName, placeDictation, placeSchema, plainTidy, readForm, talkFormSchema, titleFrom, writeTalkForm, type FormId, type RecordingForm, type TranscriptLine } from "../src/recordings";
import { placeMessages, sectionOf } from "../src/recordings/filing";
import { headingOf } from "../src/recordings/headings";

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

describe("cleanByCode", () => {
  const cleaned = (language: string, ...said: string[]) => cleanByCode(lines(...said), language).map((l) => l.text);
  it("carries out what the speaker took back and puts spoken marks in, without a language model", () => {
    const out = cleanByCode(lines("Um, the patient takes ten, no sorry, five milligrams.", "She sleeps well.", "The wound is dry comma clean."), "en");
    expect(out.map((l) => l.text)).toEqual(["The patient takes five milligrams.", "She sleeps well.", "The wound is dry, clean."]);
    expect(out.map((l) => !!l.check)).toEqual([true, false, false]);
  });
  it("leaves what only sounds like a correction or a mark", () => {
    expect(cleaned("en", "She said no, sorry is not enough.", "The trial period ended in May.")).toEqual(["She said no, sorry is not enough.", "The trial period ended in May."]);
    expect(cleaned("en", "No fever comma no chest pain.")).toEqual(["No fever, no chest pain."]);
    expect(cleaned("de", "Kein Fieber Komma keine Schmerzen.")).toEqual(["Kein Fieber, keine Schmerzen."]);
  });
  it("never touches a line somebody put right", () => {
    const [line] = lines("Give ten, no sorry, five milligrams.");
    expect(cleanByCode([{ ...line!, clean: "Give 5 mg.", edited: true }], "en")).toEqual([{ no: 1, text: "Give 5 mg." }]);
  });
  it("leaves a language it does not know as it was heard", () => {
    expect(cleaned("sv", "Um, tio, nej, fem.")).toEqual(["Um, tio, nej, fem."]);
  });
});

describe("spoken paragraphs", () => {
  it("start where they were asked for, and pauses then start none", () => {
    const said = lines("He called on Monday.", "New paragraph.", "He paid.", "By card.").map((l) => (l.no === 4 ? { ...l, startMs: 60_000, endMs: 62_000 } : l));
    const read = (ls: TranscriptLine[]) => paragraphs(cleanLines(ls.map((l, i) => ({ ...l, clean: cleanByCode(ls, "en")[i]!.text })), "en")).map((p) => p.lines.map((l) => l.no));
    expect(read(said)).toEqual([[1], [3, 4]]);
    expect(read(said.filter((l) => l.no !== 2))).toEqual([[1], [3], [4]]);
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

/** What the model answers: a kind for each of these lines. */
const filed = (said: readonly TranscriptLine[], kinds: Record<number, string>, title?: string) => JSON.stringify({ ...Object.fromEntries(said.filter((l) => kinds[l.no]).map((l) => [lineKey(l), kinds[l.no]])), ...(title && { title }) });

describe("placeDictation", () => {
  const form = formOf("visit")!;
  const said = lines("Plan: start Amlodipine 5 milligrams.", "She has had headaches for two weeks.", "Blood pressure 160 over 95.", "OK.", "Her sister moved to Leeds in 2024.");
  it("sorts the speaker's own sentences and loses none of them", async () => {
    const out = await placeDictation(form, said, whole(said), {
      language: "en",
      complete: async () => filed(said, { 1: "treatment", 2: "complaint", 3: "measured_or_seen", 4: "other", 5: "other" }, "Headaches and blood pressure"),
    });
    expect(out!.title).toBe("Headaches and blood pressure");
    expect(out!.items.map((i) => [i.section, i.lines[0]])).toEqual([["subjective", 2], ["objective", 3], ["plan", 1], ["other", 5]]);
    expect(out!.items[2]!.text).toBe(said[0]!.text);
  });
  it("shows what could not be placed instead of dropping it", async () => {
    const out = await placeDictation(form, said, whole(said), { language: "en", complete: async () => filed(said, { 2: "complaint" }) });
    expect(out!.items.map((i) => i.lines[0])).toEqual([2, 1, 3, 5]);
  });
  it("is still a document when nothing in it could be placed", async () => {
    const out = await placeDictation(form, said, whole(said), { language: "en", complete: async () => filed(said, { 1: "other", 2: "other", 3: "other", 4: "other", 5: "other" }, "Headaches") });
    expect(out!.items.map((i) => i.section)).toEqual(["plan", "other", "other", "other"]);
  });
  it("gives nothing when the model gave nothing", async () => {
    expect(await placeDictation(form, said, whole(said), { language: "en", complete: async () => "" })).toBeNull();
  });
  it("does not make up where the first lines stood, and asks for the title once", async () => {
    const long = lines(...Array.from({ length: 60 }, (_, i) => `Sentence ${i + 1} is about something else entirely.`));
    const asked: string[] = [];
    await placeDictation(form, long, whole(long), { language: "en", complete: async (m) => (asked.push(m[0]!.content as string), "{}") });
    expect(asked.length).toBeGreaterThan(1);
    expect(asked.map((a) => a.includes("Then a title"))).toEqual(asked.map((_, i) => i === 0));
    expect(asked[1]).toContain("The line before these was other.");
  });
  it("tells a long dictation's later stretches where the one before ended", async () => {
    const long = lines(...Array.from({ length: 70 }, (_, i) => `Sentence number ${i + 1} about the lease and the rent.`));
    const asked: string[] = [];
    const out = await placeDictation(formOf("attendance")!, long, whole(long), {
      language: "en",
      complete: async (m, schema) => {
        asked.push(m[0]!.content as string);
        return JSON.stringify(Object.fromEntries((schema.required as string[]).map((k) => [k, k === "title" ? "Lease and rent" : "event"])));
      },
    });
    expect([asked.length, asked[0]!.includes("title"), asked[1]!.includes("The line before these was event.")]).toEqual([2, true, true]);
    expect(out!.items).toHaveLength(70);
  });
});

describe("sections named aloud", () => {
  const locale = (name: string) => JSON.parse(readFileSync(join(__dirname, `../../i18n/locales/${name}.json`), "utf8")) as Record<string, string>;
  const placed = (id: FormId, language: string, ...said: string[]) => placeByName(formOf(id)!, lines(...said), whole(lines(...said)), language);
  const under = (id: FormId, language: string, ...said: string[]) => placed(id, language, ...said)?.items.map((i) => [i.section, i.lines[0]]) ?? null;

  it.each([["en", "en"], ["de", "de"], ["es", "es"], ["fr", "fr"], ["pt-BR", "pt"], ["ja", "ja"], ["ko", "ko"], ["zh-Hant", "zh"]])("know the names the app itself shows in %s", (name, language) => {
    const strings = locale(name);
    for (const form of FORMS) for (const { id } of form.sections) expect([strings[`form.${form.id}.${id}`], headingOf(`${strings[`form.${form.id}.${id}`]}.`, form, language)]).toEqual([strings[`form.${form.id}.${id}`], { section: id, rest: "" }]);
  });
  it("sort the dictation without a model: names leave no line, and what comes before the first one opens the document", () => {
    const said = ["Mrs Alvarez, seen on Monday.", "Subjective.", "Her knee has hurt for two weeks.", "It is worse on stairs.", "On exam, the knee is swollen.", "Assessment.", "Probably a meniscus tear.", "Plan increase ibuprofen from 200 to 400 milligrams.", "Back in two weeks.", "That's all, thank you."];
    expect(under("visit", "en", ...said)).toEqual([["subjective", 1], ["subjective", 3], ["subjective", 4], ["objective", 5], ["assessment", 7], ["plan", 8], ["plan", 9]]);
    expect(placed("visit", "en", ...said)!.title).toBe("Mrs Alvarez, seen on Monday");
  });
  it("can be come back to", () => {
    expect(under("client", "de", "Hintergrund.", "Die Klage liegt seit Mai beim Gericht.", "Stand der Dinge: der Termin ist am 3. März.", "Noch zum Hintergrund: der Vertrag ist von 2019.", "Nächste Schritte.", "Wir schreiben dem Gegner.", "Ende des Diktats.")).toEqual([["background", 2], ["background", 4], ["progress", 3], ["next", 6]]);
  });
  it("are left to the model when the speaker named only one, or only seemed to", () => {
    expect(placed("visit", "en", "Her knee hurts.", "It is swollen.", "Plan: rest.")).toBeNull();
    expect(placed("visit", "en", "Assessment by the physio was last week.", "History of asthma was denied.", "Plan of care was explained.")).toBeNull();
    expect(placed("visit", "sv", "Subjective.", "Ont i knät.", "Objective.", "Svullet.", "Plan.", "Vila.")).toBeNull();
  });
  it("hold for the sentence that follows even when the model puts it elsewhere", async () => {
    const said = lines("Her knee hurts.", "Plan.", "She will see the physio.");
    const out = await placeDictation(formOf("visit")!, said, whole(said), { language: "en", complete: async () => filed(said, { 1: "complaint", 2: "other", 3: "complaint" }, "Knee") });
    expect(out!.items.map((i) => [i.section, i.lines[0]])).toEqual([["subjective", 1], ["plan", 3]]);
  });
  it("are not printed twice", () => {
    const [line] = lines("Plan: start amlodipine 5 milligrams.");
    const at = (section: string) => readForm({ recordingId: "a", form: "visit", items: [{ id: "1", section, text: "", lines: [1] }], modelId: null, createdAt: 1, coveredMs: 1 }, [line!], "en").items[0]!.text;
    expect([at("plan"), at("subjective")]).toEqual(["Start amlodipine 5 milligrams.", "Plan: start amlodipine 5 milligrams."]);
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
    const read = readForm(form, [{ ...a!, clean: "Five.", check: true }, { ...b!, clean: "" }, c!], "en");
    expect(read.items).toEqual([{ id: "1", section: "plan", text: "Five.", lines: [1], check: true }, { id: "3", section: "plan", text: "as heard", lines: [3] }, { id: "4", section: "plan", text: "Written by a model.", lines: [1] }]);
  });
});

it.each(["de", "en", "es", "fr", "ja", "ko", "pt", "zh"])("shows the model a filed dictation in %s for every form, with every kind of line in it", (language) => {
  for (const form of FORMS) {
    const [, asked, answered] = placeMessages(lines("x"), form, language);
    const kinds = Object.values(JSON.parse(answered!.content) as Record<string, string>);
    expect([form.id, kinds.length]).toEqual([form.id, asked!.content.split("\n").length]);
    const known = (placeSchema(lines("x"), form, false).properties as Record<string, { enum: string[] }>)["1 x"]!.enum;
    expect([form.id, [...new Set(kinds)].sort()]).toEqual([form.id, [...known].sort()]);
    expect(new Set(kinds.map((k) => sectionOf(form, k)))).toEqual(new Set([...form.sections.map((s) => s.id), "other"]));
  }
});

it("every form has sections of its own, and none is called like the place for the rest", () => {
  for (const f of FORMS) expect(new Set([...f.sections.map((s) => s.id), "other"]).size).toBe(f.sections.length + 1);
});

describe("the forms' answers as a grammar", () => {
  const said = lines("One.", "Two.");
  it("asks for one kind per line, by the line's own number and first words", () => {
    const g = compactGrammar(placeSchema(said, formOf("client")!, true));
    expect(g).toContain(String.raw`"\"1 One.\": "`);
    expect(g).toContain(String.raw`", \"title\": "`);
    for (const kind of ["subject", "news", "we_will", "other"]) expect(g).toContain(`"\\"${kind}\\""`);
    /* A rule's name in the grammar may hold only letters, digits and dashes. */
    for (const rule of g.split("\n")) expect(rule).toMatch(/^[a-zA-Z0-9-]+ ::= \S/);
  });
  it("holds whatever a line begins with, and never two rules of one name", () => {
    const g = compactGrammar(placeSchema(lines('He said "no" \\ then left.', "敷金返還の件で、今朝、電話で打ち合わせた。", "", "1 2 3 4"), formOf("attendance")!, true));
    expect(g).toContain(String.raw`"\"1 He said no then\": "`);
    expect(g).toContain(String.raw`", \"2 敷金返還の件で、\": "`);
    const names = g.split("\n").map((r) => r.split(" ::= ")[0]);
    expect(new Set(names).size).toBe(names.length);
    for (const rule of g.split("\n")) expect(rule).toMatch(/^[a-zA-Z0-9-]+ ::= \S/);
  });
  it("lets a conversation's form name only its own lines", () => {
    const g = compactGrammar(talkFormSchema(said, formOf("visit")!));
    expect(g).toContain('root-items-item-line ::= "1" | "2"');
  });
});
