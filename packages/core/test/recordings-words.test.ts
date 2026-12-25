import { describe, expect, it } from "vitest";
import { applyWords, learnable, withWord, worthLearning, type TranscriptLine } from "../src";

const pairs = (before: string, after: string, language: string | null = "en") => learnable(before, after, language).map((p) => `${p.heard} > ${p.meant}`);
const line = (text: string, clean?: string, edited = clean !== undefined): TranscriptLine => ({ no: 1, startMs: 0, endMs: 1000, text, ...(clean !== undefined && { clean }), ...(edited && { edited }) });

describe("what a corrected line can teach", () => {
  it("learns a name or a term that was heard wrong", () => {
    expect(pairs("She takes lysinopryl in the morning.", "She takes lisinopril in the morning.")).toEqual(["lysinopryl > lisinopril"]);
    expect(pairs("I spoke to Mr Hendriksen today.", "I spoke to Mr Henrickson today.")).toEqual(["Hendriksen > Henrickson"]);
    expect(pairs("We met Smyth and lisinapril was raised.", "We met Smith and lisinopril was raised.")).toEqual(["Smyth > Smith", "lisinapril > lisinopril"]);
    expect(pairs("The am lodipine was stopped.", "The amlodipine was stopped.")).toEqual(["am lodipine > amlodipine"]);
    expect(pairs("Sie nimmt Ramiprill seit Mai.", "Sie nimmt Ramipril seit Mai.", "de")).toEqual(["Ramiprill > Ramipril"]);
    expect(pairs("Le dossier Lefèbre est clos.", "Le dossier Lefebvre est clos.", "fr")).toEqual(["Lefèbre > Lefebvre"]);
    expect(pairs("La señora Echevaría llamó.", "La señora Echeverría llamó.", "es")).toEqual(["Echevaría > Echeverría"]);
    expect(pairs("A Doutora Gonsalves ligou.", "A Doutora Gonçalves ligou.", "pt")).toEqual(["Gonsalves > Gonçalves"]);
  });

  it("never learns what changes a dose, a sum, a date or the sense", () => {
    for (const [before, after, language] of [
      ["He takes fifteen of them.", "He takes fifty of them.", "en"],
      ["He takes 15 mg.", "He takes 50 mg.", "en"],
      ["Come back on Tuesday.", "Come back on Thursday.", "en"],
      ["Come back in June.", "Come back in July.", "en"],
      ["Give two milligrams.", "Give two micrograms.", "en"],
      ["This is hypertension.", "This is hypotension.", "en"],
      ["The intravenous line.", "The inter venous line.", "en"],
      ["The pain has increased.", "The pain has decreased.", "en"],
      ["She was never there.", "She was ever there.", "en"],
      ["Er kommt am Dienstag.", "Er kommt am Donnerstag.", "de"],
      ["Es sind fünfzehn Tabletten.", "Es sind fünfzig Tabletten.", "de"],
      ["Er hat keine Schmerzen.", "Er hat kleine Schmerzen.", "de"],
      ["Son sesenta pastillas.", "Son setenta pastillas.", "es"],
      ["Il prend trois comprimés.", "Il prend treize comprimés.", "fr"],
      ["São sessenta comprimidos.", "São setenta comprimidos.", "pt"],
    ] as const)
      expect([before, pairs(before, after, language)]).toEqual([before, []]);
  });

  it("leaves another word put in its place, a mere capital, and an insertion or a deletion", () => {
    expect(pairs("The client called.", "The landlord called.")).toEqual([]);
    expect(pairs("We met helen.", "We met Helen.")).toEqual([]);
    expect(pairs("We met Helen.", "We met Helen Carter.")).toEqual([]);
    expect(pairs("We met Helen Carter.", "We met Helen.")).toEqual([]);
    expect(pairs("Helen met Jon.", "Helen met Jo.")).toEqual([]);
    /* Put right in one place and left in the other: it means both. */
    expect(pairs("The lessor paid the lessor.", "The lessor paid the lessee.")).toEqual([]);
  });

  it("finds the word in a text without spaces, and without the particle in a Korean one", () => {
    expect(pairs("昨日アムロジビンを飲んだ。", "昨日アムロジピンを飲んだ。", "ja")).toEqual(["アムロジビン > アムロジピン"]);
    expect(pairs("斎藤さんと話した。", "斉藤さんと話した。", "ja")).toEqual(["斎藤 > 斉藤"]);
    expect(pairs("我和曉敏談過。", "我和小明談過。", "zh")).toEqual(["曉敏 > 小明"]);
    /* One sign inside a long run says nothing about where the word begins. */
    expect(pairs("我和陳經理談過。", "我和程經理談過。", "zh")).toEqual([]);
    expect(pairs("김민주이 왔다.", "김민수이 왔다.", "ko")).toEqual(["김민주 > 김민수"]);
    expect(pairs("会議は三月です。", "会議は四月です。", "ja")).toEqual([]);
    expect(pairs("左膝が痛い。", "右膝が痛い。", "ja")).toEqual([]);
  });
});

describe("when it is worth asking", () => {
  const pair = { heard: "lysinopryl", meant: "lisinopril" };

  it("asks after the same correction in another line", () => {
    expect(worthLearning(pair, [])).toBeNull();
    expect(worthLearning(pair, [line("Start lysinopryl.", "Start lisinopril.")])).toEqual(pair);
    expect(worthLearning(pair, [line("Start lysinopryl.", "Start losartan.")])).toBeNull();
    expect(worthLearning(pair, [line("Start lysinopryl.", "Start lisinopril.", false)])).toBeNull();
  });

  it("does not ask where the heard word was also left standing", () => {
    const again = line("The lessor signed.", "The lessee signed.");
    expect(worthLearning({ heard: "lessor", meant: "lessee" }, [again])).not.toBeNull();
    expect(worthLearning({ heard: "lessor", meant: "lessee" }, [again, line("The lessor pays the tax.")])).toBeNull();
    expect(worthLearning({ heard: "lessor", meant: "lessee" }, [again, line("A lessorship.")])).not.toBeNull();
  });

  it("drops a capital that only began the sentence", () => {
    expect(worthLearning({ heard: "Lysinopryl", meant: "Lisinopril" }, [line("Start lysinopryl.", "Start lisinopril.")])).toEqual({ heard: "Lysinopryl", meant: "lisinopril" });
  });
});

describe("learned words", () => {
  const words = [
    { heard: "lysinopryl", meant: "lisinopril" },
    { heard: "Hendriksen", meant: "Henrickson" },
    { heard: "am lodipine", meant: "amlodipine" },
    { heard: "アムロジビン", meant: "アムロジピン" },
    { heard: "김민주", meant: "김민수" },
  ];

  it("are written wherever exactly they are heard, and nowhere else", () => {
    expect(applyWords("Lysinopryl again, LYSINOPRYL for Hendriksen's father.", words)).toBe("Lisinopril again, lisinopril for Henrickson's father.");
    expect(applyWords("Stop the am  lodipine; I am on lysinopryls.", words)).toBe("Stop the amlodipine; I am on lysinopryls.");
    expect(applyWords("昨日アムロジビンとlysinoprylを飲んだ。", words)).toBe("昨日アムロジピンとlisinoprilを飲んだ。");
    expect(applyWords("김민주는 왔다.", words)).toBe("김민수는 왔다.");
    expect(applyWords("Nothing here.", [])).toBe("Nothing here.");
  });

  it("are written once, never one out of another", () => {
    expect(applyWords("Anna and Hanna", [{ heard: "Anna", meant: "Hanna" }, { heard: "Hanna", meant: "Johanna" }])).toBe("Hanna and Johanna");
  });

  it("keep the newest word on each spelling", () => {
    const list = withWord(words, { heard: "Lysinopryl", meant: "lisinopril HCT" });
    expect(list.filter((w) => /^lys/i.test(w.heard))).toEqual([{ heard: "Lysinopryl", meant: "lisinopril HCT" }]);
    expect(withWord([{ heard: "Smyth", meant: "Smith" }], { heard: "Smith", meant: "Smyth" })).toEqual([{ heard: "Smith", meant: "Smyth" }]);
  });
});
