import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compactGrammar } from "../src/llm/grammar";
import { cleanByCode, cleanLines, FORMS, formOf, lineKey, paragraphs, placeByName, placeDictation, placeSchema, plainTidy, readForm, talkFormSchema, titleFrom, writeTalkForm, type FormId, type RecordingForm, type TranscriptLine } from "../src/recordings";
import { placeMessages, sectionOf } from "../src/recordings/filing";
import { headingOf, isGreeting, isOwnName } from "../src/recordings/headings";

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
  it.each([
    ["en", ["She paid a deposit of 1100, no, sorry.", "1050 pounds by bank transfer."], ["She paid a deposit of 1050 pounds by bank transfer.", ""]],
    ["en", ["The hearing is on Tuesday, correction.", "Thursday the 14th. She will be there."], ["The hearing is on Thursday the 14th.", "She will be there."]],
    ["en", ["Her weight is 171 pounds.", "No, sorry.", "174 pounds."], ["Her weight is 174 pounds.", "", ""]],
    ["de", ["Die Frist endet am 12., Korrektur.", "Am 14. November."], ["Die Frist endet am 14. November.", ""]],
    ["es", ["Ganaba 12.500, perdón.", "13.500 pesos al mes."], ["Ganaba 13.500 pesos al mes.", ""]],
    ["fr", ["Le loyer est de 720 euros, pardon.", "740 euros par mois."], ["Le loyer est de 740 euros par mois.", ""]],
    ["pt", ["Peso de 81, desculpa.", "84 quilos."], ["Peso de 84 quilos.", ""]],
    ["ja", ["敷金は15万円失礼しました。", "17万円を預けています"], ["敷金は17万円を預けています", ""]],
    ["ko", ["보증금은 3천만 원, 아니.", "5천만 원입니다."], ["보증금은 5천만 원입니다.", ""]],
    ["zh", ["押金三萬四千，抱歉。", "三萬六千元。"], ["押金三萬六千元。", ""]],
  ])("carries out a correction whose right words come after a pause (%s)", (language, said, meant) => {
    const clean = cleanByCode(lines(...said), language);
    expect(clean.map((l) => l.text)).toEqual(meant);
    expect(clean[0]!.check).toBe(true);
  });
  it.each([
    ["en", ["She paid 1100, no, sorry.", "Let me look that up."], [true, false]],
    ["en", ["Her blood pressure is 142 over 90, sorry.", "Pulse 76."], [true, false]],
    ["en", ["Does she smoke?", "No.", "She has 3 children."], [false, false, false]],
    ["en", ["I told her I was sorry.", "She has 3 children."], [false, false]],
    ["ja", ["お待たせして失礼しました。", "本日は3名来ました。"], [false, false]],
    ["ko", ["보증금은 3천만 원, 아니.", "월세는 60만 원입니다."], [true, false]],
  ])("leaves a line that goes on to something else as it was said (%s %#)", (language, said, marks) => {
    const clean = cleanByCode(lines(...said), language);
    expect(clean.map((l) => l.text)).toEqual(said);
    expect(clean.map((l) => !!l.check)).toEqual(marks);
  });
  it("marks both lines when the second corrects the first and cannot be carried out", () => {
    const marks = (...texts: string[]) => cleanByCode(lines(...texts), "en").map((l) => !!l.check);
    expect(marks("Her weight is 171.", "No, sorry, the left knee is the bad one.")).toEqual([true, true]);
    expect(marks("He came alone.", "Her weight is 171. No, sorry, the left knee is the bad one.")[0]).toBe(false);
  });
  it.each([
    ["en", ["The lock report is dated the eighth of June.", "The invoice came in two days later.", "Correction to the date on the report, the eighteenth of June."], [true, false, true]],
    ["de", ["Die Quittung lautet auf 76 Euro.", "Die Quittung kam gestern per Post.", "Beim Betrag bitte 67 Euro."], [true, false, true]],
    ["de", ["Befund über der linken Schulterblattkante.", "Bitte links durch rechts ersetzen."], [true, true]],
    ["ko", ["봉투에 도면이 13장 들어 있습니다.", "계약서 사본은 따로 묶어 뒀습니다.", "도면 장수는 30장으로 고쳐 주세요."], [true, false, true]],
    ["ja", ["左の母指に圧痛あり。", "右でした。"], [true, true]],
    ["de", ["Mitgebracht hat sie eine handschriftliche Liste der Schachteln.", "Sie zahlt bar.", "Ach, bei einer Schachtel steht auf ihrer Liste Kopien."], [false, true, true]],
  ] as [string, string[], boolean[]][])("in %s marks the line a correction it cannot carry out speaks of: %s", (language, said, marks) => {
    const clean = cleanByCode(lines(...said), language);
    expect(clean.map((l) => l.text)).toEqual(said);
    expect(clean.map((l) => !!l.check)).toEqual(marks);
  });
  it("marks no line somebody put right", () => {
    const [first, second] = lines("Die Quittung lautet auf 76 Euro.", "Beim Betrag bitte 67 Euro.");
    expect(cleanByCode([{ ...first!, edited: true }, second!], "de").map((l) => !!l.check)).toEqual([false, true]);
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
    expect(titleFrom(clean("Mrs Alvarez came in today because of a swollen left knee that started two weeks ago."))).toBe("Mrs Alvarez came in today because of a swollen left knee that…");
    expect(titleFrom(clean("昨日より右膝の痛みがあり階段の昇り降りで特に強くなるとのことで来院された患者さんです。")).length).toBe(33);
    expect(titleFrom(clean("Besprechung mit Frau Sabine Krüger am 9. November. Neues Mandat."))).toBe("Besprechung mit Frau Sabine Krüger am 9. November");
    expect(titleFrom([])).toBe("");
  });
  it("passes over a greeting and the document's own name, unless there is nothing else", () => {
    expect(titleFrom(clean("Sehr geehrte Frau Lindner,", "die Wand ist repariert."), "de")).toBe("Die Wand ist repariert");
    expect(titleFrom(clean("相談記録です。", "佐藤美咲さんと面談しました。"), "ja")).toBe("佐藤美咲さんと面談しました");
    expect(titleFrom(clean("Dear Mr Pellan,"), "en")).toBe("Dear Mr Pellan");
  });
  it("passes over words that only start the recording", () => {
    expect(titleFrom([{ no: 1, text: "Right, start dictation." }, { no: 2, text: "Pharmacist on the phone about the sertraline shortage." }], "en")).toBe("Pharmacist on the phone about the sertraline shortage");
  });
  it("cuts a long one where a clause ends", () => {
    expect(titleFrom(clean("Attendance on Helen Carter at our office, 9th of November, 35 minutes."))).toBe("Attendance on Helen Carter at our office, 9th of November");
    expect(titleFrom(clean("昨日より右膝の痛みがあり、階段の昇り降りで特に強くなる、とのことで来院された患者さんです。"))).toBe("昨日より右膝の痛みがあり、階段の昇り降りで特に強くなる");
  });
});

/** What the model answers: a kind for each of these lines. */
const filed = (said: readonly TranscriptLine[], kinds: Record<number, string | undefined>) => JSON.stringify(Object.fromEntries(said.filter((l) => kinds[l.no]).map((l) => [lineKey(l), kinds[l.no]])));

describe("placeDictation", () => {
  const form = formOf("visit")!;
  const said = lines("Plan: start Amlodipine 5 milligrams.", "She has had headaches for two weeks.", "Blood pressure 160 over 95.", "OK.", "Her sister moved to Leeds in 2024.");
  it("sorts the speaker's own sentences and loses none of them", async () => {
    const out = await placeDictation(form, said, whole(said), {
      language: "en",
      complete: async () => filed(said, { 1: "treatment", 2: "complaint", 3: "measured_or_seen", 4: "other", 5: "other" }),
    });
    expect(out!.items.map((i) => [i.section, i.lines[0]])).toEqual([["subjective", 2], ["objective", 3], ["plan", 1], ["other", 5]]);
    expect(out!.items[2]!.text).toBe(said[0]!.text);
  });
  /** The same, with no heading in it. */
  const plain = lines("Start Amlodipine 5 milligrams.", ...said.slice(1).map((l) => l.text));
  it("shows what could not be placed instead of dropping it", async () => {
    const out = await placeDictation(form, plain, whole(plain), { language: "en", complete: async () => filed(plain, { 2: "complaint" }) });
    expect(out!.items.map((i) => [i.section, i.lines[0]])).toEqual([["subjective", 1], ["subjective", 2], ["other", 3], ["other", 5]]);
  });
  it("is still a document when nothing in it could be placed", async () => {
    const out = await placeDictation(form, plain, whole(plain), { language: "en", complete: async () => filed(plain, { 1: "other", 2: "other", 3: "other", 4: "other", 5: "other" }) });
    expect(out!.items.map((i) => i.section)).toEqual(["subjective", "other", "other", "other"]);
  });
  it("puts what it is about first, when the model could not place it", async () => {
    const note = lines("Attendance note.", "Attendance on Helen Carter at our office, 9th of November, 35 minutes.", "She rents a flat from Peter Marsh.", "I will send the letter by the 13th.");
    const at = async (first: string, form: FormId = "attendance", said = note) => (await placeDictation(formOf(form)!, said, whole(said), { language: "en", complete: async () => filed(said, { 1: "other", 2: first, 3: said.length > 3 ? "event" : "news", ...(said.length > 3 ? { 4: "to_do" } : {}) }) }))!.items.map((i) => [i.section, i.lines[0]]);
    expect((await at("other"))[0]).toEqual(["matter", 2]);
    expect((await at("to_do"))[0]).toEqual(["matter", 2]);
    expect((await at("lawyer_explained"))[0]).not.toEqual(["matter", 2]);
    const letter = lines("Dear Mr Pellan of Pellan and Sons,", "This is about the collision on Mill Hill last Tuesday.", "The insurer has the report.");
    expect((await at("other", "client", letter)).slice(0, 2)).toEqual([["background", 1], ["background", 2]]);
  });
  it("knows a new matter by what the lawyer calls it, wherever the model puts it", async () => {
    const heads = async (language: string, ...texts: string[]) => {
      const note = lines(...texts);
      return (await placeDictation(formOf("attendance")!, note, whole(note), { language, complete: async () => filed(note, { 1: "event", 2: "event", 3: "event" }) }))!.items.filter((i) => i.section === "matter").map((i) => i.lines[0]);
    };
    expect(await heads("en", "Attendance on Mrs Carter, 35 minutes.", "New matter, the return of a deposit.", "She moved out in September.")).toEqual([2]);
    expect(await heads("de", "Besprechung mit Frau Krüger.", "Neues Mandat im Arbeitsrecht.", "Sie ist seit 2019 dort.")).toEqual([2]);
    expect(await heads("es", "Reunión con la señora Morales.", "Asunto nuevo, un despido.", "Trabajó ahí como cajera.")).toEqual([2]);
    expect(await heads("fr", "Rendez-vous avec Mme Lambert.", "Nouveau dossier, restitution d'un dépôt de garantie.", "Elle a rendu les clés.")).toEqual([2]);
    expect(await heads("pt", "Atendimento da senhora Oliveira.", "Caso novo, verbas rescisórias.", "Ela foi dispensada.")).toEqual([2]);
    expect(await heads("ja", "佐藤さんと事務所で話しました。", "新しい案件です。", "鍵は返しました。")).toEqual([2]);
    expect(await heads("ko", "한지영 씨와 상담했습니다.", "새 사건이고 보증금을 돌려받는 사건입니다.", "열쇠는 돌려주었습니다.")).toEqual([2]);
    expect(await heads("zh", "今天和黃小姐見面。", "這是新的案件。", "鑰匙已經還了。")).toEqual([2]);
    expect(await heads("en", "Attendance on Mrs Carter.", "New case law was published in May.", "New files were found by the landlord.")).toEqual([]);
  });
  it("is called by the speaker's first sentence that says something, whatever the model answers", async () => {
    const titled = async (...texts: string[]) => {
      const note = lines(...texts);
      return (await placeDictation(form, note, whole(note), { language: "en", complete: async () => JSON.stringify({ ...JSON.parse(filed(note, { 2: "complaint", 3: "complaint" })), title: "Dizziness" }) }))!.title;
    };
    expect(await titled("Back about the room spinning since yesterday.", "No ringing in the ears.")).toBe("Back about the room spinning since yesterday");
    expect(await titled("Visit note.", "Tom Baker, sixty two, high blood pressure.", "He feels well.")).toBe("Tom Baker, sixty two, high blood pressure");
    expect(await titled("Dear Mr Pellan,", "This is about the collision on Mill Hill last Tuesday.", "The insurer has the report.")).toBe("This is about the collision on Mill Hill last Tuesday");
  });
  it("asks the model only about what the speaker did not settle", async () => {
    const mixed = lines("Tom Baker, sixty two, high blood pressure.", "Pressure today 150 over 90.", "Assessment, hypertension, not at target.", "Plan, increase amlodipine to ten milligrams.", "Back in four weeks.");
    const out = await placeDictation(form, mixed, whole(mixed), { language: "en", complete: async () => filed(mixed, { 1: "treatment", 2: "measured_or_seen", 3: "complaint", 4: "complaint", 5: "complaint" }) });
    expect(out!.items.map((i) => [i.section, i.lines[0]])).toEqual([["subjective", 1], ["objective", 2], ["assessment", 3], ["plan", 4], ["plan", 5]]);
  });
  it("gives nothing when the model gave nothing", async () => {
    expect(await placeDictation(form, said, whole(said), { language: "en", complete: async () => "" })).toBeNull();
  });
  it("does not make up where the first lines stood, and never asks for a title", async () => {
    const long = lines(...Array.from({ length: 60 }, (_, i) => `Sentence ${i + 1} is about something else entirely.`));
    const asked: string[] = [];
    await placeDictation(form, long, whole(long), { language: "en", complete: async (m) => (asked.push(m[0]!.content as string), "{}") });
    expect(asked.length).toBeGreaterThan(1);
    expect(asked.filter((a) => /title/i.test(a))).toEqual([]);
    expect(asked[1]).toContain("The line before these was other.");
  });
  it("tells a long dictation's later stretches where the one before ended", async () => {
    const long = lines(...Array.from({ length: 70 }, (_, i) => `Sentence number ${i + 1} about the lease and the rent.`));
    const asked: string[] = [];
    const out = await placeDictation(formOf("attendance")!, long, whole(long), {
      language: "en",
      complete: async (m, schema) => {
        asked.push(m[0]!.content as string);
        return JSON.stringify(Object.fromEntries((schema.required as string[]).map((k) => [k, "event"])));
      },
    });
    expect([asked.length, asked[1]!.includes("The line before these was event.")]).toEqual([2, true]);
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
  it.each([["en", "en"], ["de", "de"], ["es", "es"], ["fr", "fr"], ["pt-BR", "pt"], ["ja", "ja"], ["ko", "ko"], ["zh-Hant", "zh"]])("are left out of the sentence in %s only when the page prints that very word", (name, language) => {
    const strings = locale(name);
    for (const form of FORMS) for (const { id } of form.sections) expect([form.id, id, headingOf(`${strings[`form.${form.id}.${id}`]}: xyz 5.`, form, language)]).toEqual([form.id, id, { section: id, rest: "Xyz 5." }]);
  });
  it.each<[FormId, string, string, string | null]>([
    ["visit", "en", "Provisional diagnosis: scaphoid fracture.", "assessment"],
    ["visit", "de", "Verdachtsdiagnose: Pneumonie.", "assessment"],
    ["visit", "fr", "Hypothèse diagnostique: pneumonie.", "assessment"],
    ["visit", "pt", "Hipótese diagnóstica: pneumonia.", "assessment"],
    ["visit", "en", "Past medical history: hypertension.", "subjective"],
    ["visit", "ja", "既往歴：高血圧。", "subjective"],
    ["visit", "en", "Under treatment, the rash cleared.", null],
    ["visit", "en", "O-negative blood group.", null],
    ["visit", "en", "A-fib known since 2019.", null],
    ["visit", "en", "P-waves are absent.", null],
    ["attendance", "en", "Re-served the notice on 3 May.", null],
    ["attendance", "en", "The client, Mrs Harris, did not sign.", null],
    ["attendance", "de", "Der Mandant, Herr Weber, lehnt ab.", null],
    ["attendance", "en", "Her instructions, not in writing, were to wait.", "instructions"],
  ])("never cost a word that changes what was said (%s, %s: %s)", (id, language, text, section) => {
    const at = headingOf(text, formOf(id)!, language);
    expect([at?.section ?? null, at?.rest ?? text]).toEqual([section, text]);
  });
  it("keep a line that is only a name, when the name says more than the title above it", () => {
    expect(under("visit", "en", "Subjective.", "Her wrist hurts.", "Objective.", "It is swollen.", "Provisional diagnosis.", "Scaphoid fracture.", "Plan.", "A scan.")).toEqual([["subjective", 2], ["objective", 4], ["assessment", 5], ["assessment", 6], ["plan", 8]]);
  });
  it.each([["en", "en"], ["de", "de"], ["es", "es"], ["fr", "fr"], ["pt-BR", "pt"], ["ja", "ja"], ["ko", "ko"], ["zh-Hant", "zh"]])("are not mistaken for the document's own name in %s, which the page prints already", (name, language) => {
    const strings = locale(name);
    for (const form of FORMS) {
      const own = strings[`form.${form.id}`]!;
      expect([own, isOwnName(`${own}.`, language), isOwnName(own, language), headingOf(`${own}.`, form, language)]).toEqual([own, true, true, null]);
      for (const { id } of form.sections) expect([id, isOwnName(`${strings[`form.${form.id}.${id}`]}.`, language)]).toEqual([id, false]);
    }
  });
  it.each([
    ["en", "Attendance note on Helen Carter.", "Dear Mr Pellan,", "Dear oh dear, what a morning that was at the county court."],
    ["de", "Aktenvermerk zu Frau Krüger.", "Sehr geehrte Frau Lindner,", "Sehr geehrte Damen waren keine anwesend, nur der Hausmeister mit seinem Sohn."],
    ["fr", "La note au dossier est prête.", "Cher confrère,", "Le loyer est cher."],
    ["ja", "相談記録を送りました。", "石田様、いつもお世話になっております。", "石田様は来ませんでした。"],
    ["ko", "상담 기록을 보냈습니다.", "안녕하세요, 이사님.", "이사님은 오지 않았습니다."],
    ["zh", "諮詢紀錄已經寄出了。", "林小姐您好。", "林小姐沒有來。"],
  ])("leave a sentence in %s that only mentions the document, and know a greeting from one", (language, mentions, greets, not) => {
    expect([isOwnName(mentions, language), isGreeting(greets, language), isGreeting(not, language)]).toEqual([false, true, false]);
  });
  it("does not write the document's own name into it", () => {
    expect(under("visit", "ja", "診療メモです。", "主訴。", "膝の痛みがあります。", "所見。", "腫れています。", "計画。", "安静にします。")).toEqual([["subjective", 3], ["objective", 5], ["plan", 7]]);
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
    ["zh", ["主訴。", "膝蓋痛。", "檢查。", "腫脹。", "計畫。", "休息。", "過去病時再補充一點。", "她對盤尼西林過敏。"]],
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
    const out = await placeDictation(formOf("visit")!, said, whole(said), { language: "en", complete: async () => filed(said, { 1: "complaint", 2: "other", 3: "complaint" }) });
    expect(out!.items.map((i) => [i.section, i.lines[0]])).toEqual([["subjective", 1], ["plan", 3]]);
  });
  it("are not a single letter that begins a sentence", async () => {
    const said = lines("Her knee hurts.", "On exam, the knee is swollen.", "A routine check in two weeks is enough.");
    const out = await placeDictation(formOf("visit")!, said, whole(said), { language: "en", complete: async () => filed(said, { 1: "complaint", 2: "measured_or_seen", 3: "next_step" }) });
    expect(out!.items.map((i) => [i.section, i.lines[0]])).toEqual([["subjective", 1], ["objective", 2], ["plan", 3]]);
  });
  const letter = async (id: FormId, language: string, kinds: Record<number, string>, ...texts: string[]) => {
    const said = lines(...texts);
    const out = await placeDictation(formOf(id)!, said, whole(said), { language, complete: async () => filed(said, kinds) });
    return readForm({ recordingId: "a", form: id, items: out!.items.map((i, n) => ({ ...i, id: String(n), text: "" })), modelId: null, createdAt: 1, coveredMs: 1 }, said, language).items.map((i) => [i.section, i.text]);
  };
  it("for a visit note stay out of the referral letter made from it", async () => {
    const said = ["Linda Harris, 58, here about her blood pressure.", "On exam, the first reading was 154 over 92.", "Assessment high blood pressure, still above goal.", "Plan refer to cardiology within two weeks.", "Going back to her history, she is allergic to penicillin."];
    expect(await letter("referral", "en", { 1: "who_and_why", 2: "measured_or_seen", 3: "asks_colleague", 4: "asks_colleague", 5: "earlier_or_medicine" }, ...said)).toEqual([
      ["reason", "Linda Harris, 58, here about her blood pressure."],
      ["history", "She is allergic to penicillin."],
      ["findings", "On exam, the first reading was 154 over 92."],
      ["findings", "High blood pressure, still above goal."],
      ["request", "Refer to cardiology within two weeks."],
    ]);
  });
  it("for an attendance note stay out of the client's letter", async () => {
    const said = ["Besprechung mit Frau Krüger.", "Die Kündigung kam am 5. November.", "Wir reichen die Klage ein.", "Nachtrag zum Sachverhalt.", "Der Betrieb hat 40 Mitarbeiter."];
    expect(await letter("client", "de", { 1: "subject", 2: "news", 3: "we_will", 4: "earlier", 5: "earlier" }, ...said)).toEqual([["background", said[0]], ["background", said[4]], ["progress", said[1]], ["next", said[2]]]);
  });
  it("in a letter dictated as a letter are its own", async () => {
    const said = ["Referral for Ms Merrow, who cannot wear her work gloves.", "On examination the scar is closed.", "Would you see her for scar sensitivity?", "One extra bit of history, she tried a bigger glove.", "A routine slot is fine."];
    expect((await letter("referral", "en", { 1: "who_and_why", 2: "measured_or_seen", 3: "asks_colleague", 4: "earlier_or_medicine", 5: "asks_colleague" }, ...said)).map(([at]) => at)).toEqual(["reason", "history", "findings", "request", "request"]);
  });
  it("leave a decimal that begins with its point whole", () => {
    expect(headingOf("Plan .5 mg daily.", formOf("visit")!, "en")).toEqual({ section: "plan", rest: ".5 mg daily." });
    expect(headingOf("接下來的計畫，amlodipine 增加到 5 毫克。", formOf("visit")!, "zh")).toEqual({ section: "plan", rest: "Amlodipine 增加到 5 毫克。" });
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
  it("takes the mark off a line that was corrected, also when the mark was put there on filing", () => {
    const [a, b] = lines("Ramitril five milligrams.", "Review in two weeks.");
    const form = stored([{ id: "1", section: "plan", text: "", lines: [1], check: true }, { id: "2", section: "plan", text: "", lines: [2], check: true }]);
    const read = readForm(form, [{ ...a!, clean: "Ramipril five milligrams.", edited: true }, b!], "en");
    expect(read.items).toEqual([{ id: "1", section: "plan", text: "Ramipril five milligrams.", lines: [1], edited: true }, { id: "2", section: "plan", text: "Review in two weeks.", lines: [2], check: true }]);
  });
});

it.each(["de", "en", "es", "fr", "ja", "ko", "pt", "zh"])("shows the model a filed dictation in %s for every form, with every kind of line in it", (language) => {
  for (const form of FORMS) {
    const [, asked, answered] = placeMessages(lines("x"), form, language);
    const filedAs = JSON.parse(answered!.content) as Record<string, string>;
    const kinds = Object.values(filedAs);
    expect([form.id, kinds.length]).toEqual([form.id, asked!.content.split("\n").length]);
    const known = (placeSchema(lines("x"), form).properties as Record<string, { enum: string[] }>)["1 x"]!.enum;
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
    const g = compactGrammar(placeSchema(said, formOf("client")!));
    expect(g).toContain(String.raw`"\"1 One.\": "`);
    for (const kind of ["subject", "news", "we_will", "other"]) expect(g).toContain(`"\\"${kind}\\""`);
    /* A rule's name in the grammar may hold only letters, digits and dashes. */
    for (const rule of g.split("\n")) expect(rule).toMatch(/^[a-zA-Z0-9-]+ ::= \S/);
  });
  it("holds whatever a line begins with, and never two rules of one name", () => {
    const g = compactGrammar(placeSchema(lines('He said "no" \\ then left.', "敷金返還の件で、今朝、電話で打ち合わせた。", "", "1 2 3 4"), formOf("attendance")!));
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
