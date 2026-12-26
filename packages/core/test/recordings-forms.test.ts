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
  it.each([
    ["en", "Take 600 no 400 milligrams three times a day.", "Take 400 milligrams three times a day."],
    ["en", "He paid 1100 sorry 1050 pounds.", "He paid 1050 pounds."],
    ["de", "Ibuprofen 600 nein 400 Milligramm dreimal täglich.", "Ibuprofen 400 Milligramm dreimal täglich."],
    ["es", "Ganaba 12.500 perdón 13.500 pesos al mes.", "Ganaba 13.500 pesos al mes."],
    ["fr", "Le loyer est de 720 euros je corrige 740 euros.", "Le loyer est de 740 euros."],
    ["pt", "O aluguel era de 1.800 desculpa 1.900 reais.", "O aluguel era de 1.900 reais."],
    ["ja", "体重は68キロ、訂正71キロ", "体重は71キロ"],
    ["ja", "家賃は8万円いや8万5000円です。", "家賃は8万5000円です。"],
    ["ko", "이부프로펜 600 아니 400밀리그램을 처방합니다.", "이부프로펜 400밀리그램을 처방합니다."],
    ["ko", "합의금은 3천만 원 아니 5천만 원입니다.", "합의금은 5천만 원입니다."],
    ["zh", "血壓是一百五十不對一百四十。", "血壓是一百四十。"],
    ["zh", "押金34000更正36000元。", "押金36000元。"],
  ])("in %s takes the second of two amounts said without a pause, and asks for a look: %s", (language, said, meant) => {
    expect(cleanByCode(lines(said), language)).toEqual([expect.objectContaining({ text: meant, check: true })]);
  });
  it.each([
    ["en", "Flat 4 No 12 Mill Lane."],
    ["en", "He has 3 children and no 2 pets."],
    ["de", "Zimmer 12 Nr. 4, nicht 5."],
    ["es", "Fueron 3 no 5 días."],
    ["ko", "통증은 3일 전 아니면 4일 전에 시작됐습니다."],
    ["zh", "他欠3萬不是5萬。"],
  ])("in %s leaves two amounts that are both meant: %s", (language, said) => {
    expect(cleaned(language, said)).toEqual([said]);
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
    expect(titleFrom(clean("Besprechung mit Frau Sabine Krüger am 9. November. Neues Mandat."))).toBe("Besprechung mit Frau Sabine Krüger am 9. November");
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
  /** The same, with no heading in it. */
  const plain = lines("Start Amlodipine 5 milligrams.", ...said.slice(1).map((l) => l.text));
  it("shows what could not be placed instead of dropping it", async () => {
    const out = await placeDictation(form, plain, whole(plain), { language: "en", complete: async () => filed(plain, { 2: "complaint" }) });
    expect(out!.items.map((i) => i.lines[0])).toEqual([2, 1, 3, 5]);
  });
  it("is still a document when nothing in it could be placed", async () => {
    const out = await placeDictation(form, plain, whole(plain), { language: "en", complete: async () => filed(plain, { 1: "other", 2: "other", 3: "other", 4: "other", 5: "other" }, "Headaches") });
    expect(out!.items.map((i) => i.section)).toEqual(["other", "other", "other", "other"]);
  });
  it("is called by what was said, not by a word of the form or of the instructions", async () => {
    const titled = async (title: string) => (await placeDictation(form, said, whole(said), { language: "en", complete: async () => filed(said, { 2: "complaint" }, title) }))!.title;
    for (const title of ["Dictation", "English", "other", "2 She has had headaches", "Visit note"]) expect([title, await titled(title)]).toEqual([title, "Start Amlodipine 5 milligrams"]);
    expect(await titled("Headaches for two weeks")).toBe("Headaches for two weeks");
  });
  it("is not called by something the speaker ruled out, nor by words mixed from further on", async () => {
    const dizzy = lines("Back about the room spinning since yesterday.", "No ringing in the ears.", "Worse lying on the right.", "Settles in half a minute.", "Ears look normal.", "Likely positional vertigo.");
    const titled = async (title: string) => (await placeDictation(form, dizzy, whole(dizzy), { language: "en", complete: async () => filed(dizzy, { 1: "complaint", 3: "complaint" }, title) }))!.title;
    for (const title of ["Ringing in the ears", "Spinning from vertigo"]) expect(await titled(title)).toBe("Back about the room spinning since yesterday");
    expect(await titled("Room spinning since yesterday")).toBe("Room spinning since yesterday");
  });
  it("asks the model only about what the speaker did not settle", async () => {
    const mixed = lines("Tom Baker, sixty two, high blood pressure.", "Pressure today 150 over 90.", "Assessment, hypertension, not at target.", "Plan, increase amlodipine to ten milligrams.", "Back in four weeks.");
    const out = await placeDictation(form, mixed, whole(mixed), { language: "en", complete: async () => filed(mixed, { 1: "treatment", 2: "measured_or_seen", 3: "complaint", 4: "complaint", 5: "complaint" }) });
    expect(out!.items.map((i) => [i.section, i.lines[0]])).toEqual([["subjective", 1], ["objective", 2], ["assessment", 3], ["plan", 4], ["plan", 5]]);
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
  it.each([
    ["en", ["Subjective.", "Knee pain.", "Objective.", "Swollen.", "Plan.", "Rest.", "One more thing for the history.", "She is allergic to penicillin."]],
    ["de", ["Anamnese.", "Knieschmerzen.", "Befund.", "Geschwollen.", "Procedere.", "Schonung.", "Nachtrag zur Anamnese.", "Sie verträgt kein Penicillin."]],
    ["es", ["Subjetivo.", "Dolor de rodilla.", "Objetivo.", "Hinchada.", "Plan.", "Reposo.", "Un dato más para los antecedentes.", "Es alérgica a la penicilina."]],
    ["fr", ["Anamnèse.", "Douleur au genou.", "Examen clinique.", "Genou gonflé.", "Conduite à tenir.", "Repos.", "J'ajoute un détail aux antécédents.", "Elle est allergique à la pénicilline."]],
    ["pt", ["Subjetivo.", "Dor no joelho.", "Objetivo.", "Inchado.", "Plano.", "Repouso.", "Mais um detalhe na história.", "Ela é alérgica a penicilina."]],
    ["ja", ["主訴。", "膝の痛みがあります。", "所見。", "腫れています。", "計画。", "安静にします。", "病歴に追加します。", "ペニシリンで発疹が出たことがあります。"]],
    ["ko", ["주관적 정보.", "무릎이 아픕니다.", "객관적 소견.", "부어 있습니다.", "계획.", "쉬도록 합니다.", "병력에 추가합니다.", "페니실린 알레르기가 있습니다."]],
    ["zh", ["主訴。", "膝蓋痛。", "檢查。", "腫脹。", "計畫。", "休息。", "病史再補充一點。", "她對盤尼西林過敏。"]],
  ])("take an afterthought back to its own section in %s", (language, said) => {
    expect(under("visit", language, ...said)).toEqual([["subjective", 2], ["subjective", 8], ["objective", 4], ["plan", 6]]);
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
  it("leave a decimal that begins with its point whole", () => {
    expect(headingOf("Plan .5 mg daily.", formOf("visit")!, "en")).toEqual({ section: "plan", rest: ".5 mg daily." });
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
  it("gives the speaker's own words where the model turned them round", async () => {
    const said = lines("She has no allergy to penicillin.");
    const out = await writeTalkForm(formOf("visit")!, said, { language: "en", complete: async () => JSON.stringify({ items: [{ section: "subjective", text: "She has an allergy to penicillin.", line: 1 }] }) });
    expect(out!.items).toEqual([{ section: "subjective", text: "“She has no allergy to penicillin.”", lines: [1], check: true }]);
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
    const { title, ...filedAs } = JSON.parse(answered!.content) as Record<string, string>;
    const kinds = Object.values(filedAs);
    expect(title!.length).toBeGreaterThan(5);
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
