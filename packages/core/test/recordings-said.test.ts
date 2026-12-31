import { describe, expect, it } from "vitest";
import { cleanByCode, FORMS, formOf, lineKey, placeDictation, type FormId, type TranscriptLine } from "../src/recordings";
import { isGreeting, isIdle, namesMeeting } from "../src/recordings/headings";

const lines = (...texts: string[]): TranscriptLine[] => texts.map((text, i) => ({ no: i + 1, startMs: i * 5000, endMs: i * 5000 + 4000, text }));
const wrong = (rule: (text: string, language: string) => boolean, language: string, want: boolean, said: string[]) => said.filter((text) => rule(text, language) !== want);

describe("what may be left out of a document", () => {
  it.each<[string, boolean, string[]]>([
    ["en", true, ["Dear Mr Pellan,", "Dear Mr Pellan of Pellan and Sons,", "Hello.", "Good morning, everyone.", "Dear Sir or Madam,", "Dear Dr. O'Brien,", "Dear colleague,", "Hello Peter, how are you?", "Dear Jo, I hope you are well."]],
    ["en", false, ["Hello Mrs Carter, stop warfarin today.", "Dear me, the wound is open.", "Hi fever.", "Good morning stiffness for an hour.", "Hello Peter, how are you sleeping?", "Good morning, no fever."]],
    ["de", true, ["Sehr geehrte Frau Lindner,", "Liebe Kollegin,", "Guten Tag.", "Sehr geehrte Damen und Herren,", "Sehr geehrter Herr Dr. von Stein,", "Lieber Kollege Weber,", "Hallo Frau Krüger, wie geht es Ihnen?"]],
    ["de", false, ["Liebe Frau Kern, Marcumar absetzen.", "Guten Morgen, Blutdruck 150 zu 90.", "Hallo Frau Kern, bitte Marcumar absetzen."]],
    ["es", true, ["Estimado doctor Ruiz:", "Buenas tardes.", "Estimada señora Morales:", "Querida colega,", "Hola, Patricia, ¿cómo está?"]],
    ["es", false, ["Buenas tardes, presión 150 sobre 90.", "Buenas noches de sueño."]],
    ["fr", true, ["Cher confrère,", "Madame, Monsieur,", "Bonjour.", "Bonjour docteur,", "Chère Madame Lambert,", "Madame,", "Monsieur le docteur Petit,", "Cher Monsieur,", "Bonjour Claire, comment allez-vous ?"]],
    ["fr", false, ["Le loyer est cher.", "Madame Lambert, 54 ans, lombalgie aiguë.", "Monsieur Petit a payé 1 200 euros.", "Madame Lambert.", "Docteur Petit propose une opération."]],
    ["pt", true, ["Prezada doutora Alves,", "Bom dia.", "Caro colega,", "Olá, dona Márcia.", "Oi, Rafael, tudo bem?", "Olá, dona Márcia.", "Oi, Rafael. Tudo bem?"]],
    ["pt", false, ["Cara com hematoma à direita.", "Boa noite de sono.", "Oi, Rafael, tudo bem com a perna?"]],
    ["ja", true, ["石田様、いつもお世話になっております。", "こんにちは。"]],
    ["ja", false, ["11月9日こんにちは。", "痛みはありません。"]],
    ["ko", true, ["안녕하세요, 이사님.", "안녕하세요.", "안녕하십니까, 김민수 님."]],
    ["ko", false, ["안녕하세요, 알레르기는 없습니다."]],
    ["zh", true, ["林小姐您好。", "您好，"]],
    ["zh", false, ["病人今天很好。"]],
  ])("a greeting in %s holds nothing but names: %s", (language, want, said) => {
    expect(wrong(isGreeting, language, want, said)).toEqual([]);
  });
  it.each<[string, boolean, string[]]>([
    ["en", true, ["OK.", "Okay, let me see.", "Right, start.", "Start dictation.", "So, all right.", "…", "That's all, thank you.", "Well, one moment."]],
    ["en", false, ["No.", "Yes.", "Right.", "Good.", "No allergies.", "Not yet.", "Left.", "None.", "Stable.", "So no fever.", "Start aspirin."]],
    ["de", true, ["Okay.", "Also, Moment.", "Start Diktat.", "Diktat.", "Mal sehen.", "So, fertig."]],
    ["de", false, ["Nein.", "Ja.", "Gut.", "Keine Allergien.", "Beginn gestern.", "Der Vertrag ist fertig."]],
    ["es", true, ["Vale.", "A ver.", "Bueno, empiezo.", "Listo, gracias."]],
    ["es", false, ["No.", "Sí.", "Bien.", "Sin fiebre.", "Inicio ayer."]],
    ["fr", true, ["Alors, voyons.", "D'accord.", "Début de la dictée.", "Voilà, terminé.", "C'est terminé."]],
    ["fr", false, ["Non.", "Oui.", "Bon.", "Début hier.", "Pas de fièvre.", "Le traitement est terminé."]],
    ["pt", true, ["Então, vamos lá.", "Ok.", "Pode encerrar."]],
    ["pt", false, ["Não.", "Sim.", "Bom.", "Sem febre.", "Pode encerrar o contrato."]],
    ["ja", true, ["はい、始めます。", "ええと。", "それでは、録音を開始します。", "了解です。"]],
    ["ja", false, ["はい。", "いいえ。", "なし。", "発熱なし。"]],
    ["ko", true, ["네, 시작하겠습니다.", "잠시만요.", "통화 여기까지.", "녹음은 여기까지입니다."]],
    ["ko", false, ["네.", "아니요.", "없음."]],
    ["zh", true, ["好的。", "那，開始吧。", "等一下。", "好，先這樣。"]],
    ["zh", false, ["好。", "沒有。", "對。", "無過敏。", "先這樣處理傷口。"]],
  ])("words in %s that say nothing, and never a short answer: %s", (language, want, said) => {
    expect(wrong(isIdle, language, want, said)).toEqual([]);
  });
  it.each<[string, boolean, string[]]>([
    ["en", true, ["Attendance on Helen Carter at our office, 9 November.", "Appointment of 9 November with Mrs Lambert."]],
    ["en", false, ["File the claim by 26 November.", "Call the landlord on Monday."]],
    ["de", true, ["Besprechung mit Frau Krüger am 9. November."]],
    ["de", false, ["Klage einreichen bis 26. November."]],
    ["fr", true, ["Rendez-vous avec Mme Lambert le 9 novembre."]],
    ["es", true, ["Reunión con Patricia Morales."]],
    ["pt", true, ["Atendimento de Márcia Oliveira."]],
    ["ja", true, ["佐藤美咲様との面談、11月9日。"]],
    ["ko", true, ["한지영 의뢰인 상담, 11월 9일."]],
    ["zh", true, ["黃淑芬會談，11月9日。"]],
  ])("a meeting named in %s: %s", (language, want, said) => {
    expect(wrong(namesMeeting, language, want, said)).toEqual([]);
  });
});

describe("a correction said over two lines", () => {
  it.each<[string, string[]]>([
    ["en", ["Ramipril 5 milligrams in the morning, no, sorry.", "In the evening she takes a statin."]],
    ["en", ["Allergy to penicillin, no.", "Allergy to latex, yes."]],
    ["en", ["Pain on the left: no.", "Pain on the right: yes."]],
    ["en", ["Metoprolol 50 in the morning, no.", "Metoprolol 25 in the evening."]],
    ["en", ["Metoprolol 50 in the morning? No.", "Metoprolol 25 in the evening."]],
    ["en", ["Any pain at night?", "No.", "In the morning."]],
    ["en", ["3 children, no.", "2 pets."]],
    ["de", ["Schmerzen links, nein.", "Schmerzen rechts, ja."]],
    ["de", ["Metoprolol 50 morgens, nein.", "Abends nimmt sie ein Statin."]],
    ["es", ["Dolor nocturno, no.", "Por la mañana toma ibuprofeno."]],
    ["fr", ["Douleur la nuit ? Non.", "Le matin, raideur."]],
    ["ja", ["夜の痛みはありますか。", "いいえ。", "朝です。"]],
    ["ko", ["밤에 통증이 있나요?", "아니요.", "아침에 있습니다."]],
  ])("in %s changes nothing where the \"no\" is an answer: %s", (language, said) => {
    expect(cleanByCode(lines(...said), language).map((l) => l.text)).toEqual(said);
  });
  it.each<[string, string[], [string, boolean][]]>([
    ["in place of the same words", ["The hearing is on Tuesday, correction.", "The hearing is on Thursday."], [["The hearing is on Thursday.", true], ["", false]]],
    ["when only the new words follow", ["The hearing is on Tuesday, correction.", "Thursday the 14th."], [["The hearing is on Thursday the 14th.", true], ["", false]]],
    ["as a name", ["I spoke to Dr Mayes, sorry.", "Dr Hayes."], [["I spoke to Dr Hayes.", true], ["", false]]],
    ["with what follows the sum", ["She paid 1100, no, sorry.", "1050 pounds by bank transfer."], [["She paid 1050 pounds by bank transfer.", true], ["", false]]],
    ["not at all when the two cannot be matched, and marks both", ["She paid eleven hundred pounds, no, sorry.", "One thousand fifty pounds."], [["She paid eleven hundred pounds, no, sorry.", true], ["One thousand fifty pounds.", true]]],
  ])("is put in %s", (_, said, meant) => {
    expect(cleanByCode(lines(...said), "en").map((l) => [l.text, !!l.check])).toEqual(meant);
  });
});

describe("a day taken back", () => {
  const cleaned = (language: string, ...said: string[]) => cleanByCode(lines(...said), language).map((l): [string, boolean] => [l.text, !!l.check]);
  const LETTER = "We send a letter before action by Monday, the 16th of November, we give them 14 days to pay.";

  it.each([
    ["one line", ["We send a letter before action by Friday, 13 November. Sorry, correction. By Monday, the 16th of November, we give them 14 days to pay."]],
    ["two lines", ["We send a letter before action by Friday, 13 November. Sorry, correction.", "By Monday, the 16th of November, we give them 14 days to pay."]],
    ["three lines", ["We send a letter before action by Friday, 13 November.", "Sorry, correction.", "By Monday, the 16th of November, we give them 14 days to pay."]],
  ])("gives way to the right one, with what follows it, over %s", (_, said) => {
    const out = cleaned("en", ...said);
    expect(out[0]).toEqual([LETTER, true]);
    expect(out.slice(1).every(([text]) => text === "")).toBe(true);
  });

  it.each([
    ["en", "The hearing is on 13 November. Sorry, no, Monday the 16th of November.", "The hearing is on Monday the 16th of November."],
    ["en", "On Friday, 13 November we saw Mr Oakes. Sorry, correction, on the 16th of November.", "On the 16th of November we saw Mr Oakes."],
    ["de", "Wir reichen die Klage bis zum 13. November ein. Entschuldigung, Korrektur. Bis Montag, den 16. November.", "Wir reichen die Klage bis Montag, den 16. November ein."],
    ["de", "Der Termin ist am 13. November. Entschuldigung, Montag, der 16. November.", "Der Termin ist am Montag, der 16. November."],
    ["es", "Hay que pagar antes del 13 de noviembre. Perdón, el lunes 16 de noviembre.", "Hay que pagar antes del lunes 16 de noviembre."],
    ["fr", "Le mémoire est dû avant le 13 novembre. Pardon, lundi 16 novembre.", "Le mémoire est dû avant le lundi 16 novembre."],
    ["pt", "O prazo vai até 13 de novembro. Desculpe, até segunda-feira, 16 de novembro.", "O prazo vai até segunda-feira, 16 de novembro."],
    ["ja", "期日は11月13日です。すみません、訂正、11月16日月曜日です。", "期日は11月16日月曜日です。"],
    ["ko", "기일은 11월 13일입니다. 죄송합니다, 정정합니다. 11월 16일 월요일입니다.", "기일은 11월 16일 월요일입니다."],
    ["zh", "開庭是11月13日。抱歉，更正，11月16日星期一。", "開庭是11月16日星期一。"],
  ])("is put right however it is said: %s %s", (language, said, meant) => {
    expect(cleaned(language, said)).toEqual([[meant, true]]);
  });

  it.each([
    ["when the sentence names two days", ["She was seen on 3 November and on 10 November. Sorry, correction. On Monday, the 16th of November."]],
    ["when a new sentence starts with a day", ["She was seen on 13 November. Sorry, correction. On 16 November she had a scan."]],
    ["when the days are led in by other words", ["She was seen on 13 November. Sorry, correction. By 16 November, we need the scan."]],
  ])("stays as it was spoken, marked, %s", (_, said) => {
    expect(cleaned("en", ...said)).toEqual(said.map((text) => [text, true]));
  });

  /* Each of these named, or asked for, something other than the day that was wrong. */
  it.each([
    ["en", "She took it from 3 May. Sorry, until 5 May."],
    ["en", "Was she seen on 3 May? No, on 5 May."],
    ["de", "Er nahm es ab dem 3. Mai. Entschuldigung, bis zum 5. Mai."],
    ["pt", "Está na quarta semana de gravidez. Desculpe, 3 de maio."],
    ["zh", "他每週三次服藥。抱歉，更正，星期五。"],
    ["zh", "每周五片。抱歉，更正，星期三。"],
  ])("keeps the first statement as it was spoken: %s %s", (language, said) => {
    const first = said.split(/(?<=[.?。])/u)[0]!;
    expect(cleaned(language, said).map(([text]) => text).join(" ").replace(/\s/g, "")).toContain(first.replace(/\s/g, ""));
  });

  it("does not leave two words of correction standing after one another", () => {
    expect(cleaned("en", "The right heel is sore. Sorry, correction. The left heel.")).toEqual([["The left heel is sore.", true]]);
    expect(cleaned("en", "She takes ramipril 5 milligrams. Rest is normal. Sorry, scratch that sentence.")).toEqual([["She takes ramipril 5 milligrams.", true]]);
  });
});

describe("a slip put right inside a sentence", () => {
  const cleaned = (language: string, said: string) => cleanByCode(lines(said), language).map((l) => [l.text, !!l.check]);

  /* Days, relatives and sides whose names hold one another, and corrections that leave the noun out. */
  it.each([
    ["en", "It began the day before yesterday, sorry, yesterday.", "It began yesterday."],
    ["en", "She comes back tomorrow, sorry, the day after tomorrow.", "She comes back the day after tomorrow."],
    ["en", "Send it by quarter past four, sorry, half past four.", "Send it by half past four."],
    ["en", "Pain in the right knee, sorry, in the left.", "Pain in the left knee."],
    ["en", "He was off from 3 May until 5 May, sorry, until 6 May.", "He was off from 3 May until 6 May."],
    ["de", "Sie kommt übermorgen, Entschuldigung, morgen.", "Sie kommt morgen."],
    ["de", "Schmerzen im rechten Knie, Entschuldigung, im linken.", "Schmerzen im linken Knie."],
    ["es", "Vuelve pasado mañana, perdón, mañana.", "Vuelve mañana."],
    ["es", "Dolor en la rodilla derecha, perdón, en la izquierda.", "Dolor en la rodilla izquierda."],
    ["es", "Dolor en la rodilla derecha y en el pie izquierdo, perdón, en el derecho.", "Dolor en la rodilla derecha y en el pie derecho."],
    ["fr", "La douleur a commencé avant-hier soir, non, hier matin.", "La douleur a commencé hier matin."],
    ["fr", "Douleur au genou droit, pardon, au gauche.", "Douleur au genou gauche."],
    ["pt", "Ela volta depois de amanhã, desculpe, amanhã.", "Ela volta amanhã."],
    ["pt", "Dor no joelho direito, desculpe, no esquerdo.", "Dor no joelho esquerdo."],
    ["ja", "一昨日の夜から、いや、昨日の朝から痛むそうです。", "昨日の朝から痛むそうです。"],
    ["ja", "母が糖尿病、いや、祖母が糖尿病です。", "祖母が糖尿病です。"],
    ["ko", "모레 오전, 아니, 내일 오전에 오십니다.", "내일 오전에 오십니다."],
    ["zh", "他大前天晚上，不對，前天早上開始頭痛。", "他前天早上開始頭痛。"],
    ["zh", "星期三十點開庭。抱歉，更正，星期四。", "星期四十點開庭。"],
  ])("reads as it was meant, marked: %s %s", (language, said, meant) => {
    expect(cleaned(language, said)).toEqual([[meant, true]]);
  });

  /* What is not a plain exchange is for the person who spoke to put right. */
  it.each([
    ["en", "She has no fever, sorry, fever and chills since Monday."],
    ["de", "Sie hat kein Fieber, nein, sie hat Fieber."],
    ["es", "No tiene fiebre, perdón, tiene fiebre."],
    ["pt", "Ela não tem febre, desculpe, tem febre."],
    ["ja", "熱はありません、いや、熱はあります。"],
    ["ko", "약을 안 드셨습니다, 아니, 드셨습니다."],
    ["zh", "沒有發燒，不對，有發燒。"],
    ["en", "He was off from 3 May, sorry, until 5 May."],
    ["de", "Krank seit dem 3. Mai, Entschuldigung, bis zum 5. Mai."],
    ["es", "Estuvo de baja desde el 3 de mayo, perdón, hasta el 5 de mayo."],
    ["fr", "En arrêt depuis le 3 mai, pardon, jusqu'au 5 mai."],
    ["pt", "Ficou afastado desde 3 de maio, desculpe, até 5 de maio."],
    ["ja", "5月3日から休み、いや、5月5日まで休みです。"],
    ["ko", "5월 3일부터 쉬었습니다, 아니, 5월 5일까지 쉬었습니다."],
    ["zh", "病人從5月3日起住院。抱歉，更正，到5月5日。"],
  ])("never turns a finding around or loses one end of a time: %s %s", (language, said) => {
    expect(cleaned(language, said)).toEqual([[said, true]]);
  });

  it("does not say a word twice", () => {
    for (const [text] of cleaned("en", "Pain in the upper left arm, sorry, the left arm.")) expect(text).not.toMatch(/\bthe the\b/i);
  });
});

const sorted = async (form: FormId, kinds: Record<number, string>, ...texts: string[]) => {
  const said = lines(...texts);
  const answer = Object.fromEntries(said.map((l) => [lineKey(l), kinds[l.no] ?? "other"]));
  const out = await placeDictation(formOf(form)!, said, said.map((l) => ({ no: l.no, text: l.text })), { language: "en", complete: async () => JSON.stringify(answer) });
  return out!.items.map((i) => [i.section, i.lines[0], !!i.check]);
};

describe("a dictation sorted into a document", () => {
  it("keeps every short finding the model could not place", async () => {
    expect(await sorted("visit", { 1: "complaint", 5: "treatment" }, "She fell on the stairs.", "No allergies.", "No known fracture.", "OK, let me see.", "Rest and ice.", "That's all, thank you.")).toEqual([
      ["subjective", 1, false],
      ["plan", 5, false],
      ["other", 2, false],
      ["other", 3, false],
    ]);
    expect(await sorted("attendance", { 1: "who_and_when", 3: "event" }, "Attendance on Helen Carter.", "She refused settlement.", "She rents a flat.")).toContainEqual(["other", 2, false]);
  });
  it("takes a document's name for a name only where a document begins", async () => {
    expect(await sorted("visit", { 1: "complaint", 3: "next_step" }, "Her knee is no better.", "The joint is swollen.", "Referral letter.")).toContainEqual(["plan", 3, false]);
    expect((await sorted("visit", { 2: "complaint" }, "Visit note.", "Her knee is no better.")).map(([, no]) => no)).toEqual([2]);
  });
  it("moves a lawyer's opening out of what is still to do only when it names a meeting", async () => {
    const note = ["She rents a flat from Peter Marsh.", "He keeps the deposit."];
    expect((await sorted("attendance", { 1: "to_do", 2: "event", 3: "event" }, "Appointment of 9 November with Mrs Lambert.", ...note))[0]).toEqual(["matter", 1, false]);
    expect(await sorted("attendance", { 1: "to_do", 2: "event", 3: "event" }, "File the claim by 26 November.", ...note)).toContainEqual(["actions", 1, false]);
  });
  it("opens a letter with its greeting, and leaves it out of a note", async () => {
    expect((await sorted("client", { 2: "news" }, "Dear Mrs Carter,", "The landlord has answered."))[0]).toEqual(["background", 1, false]);
    expect((await sorted("visit", { 2: "complaint" }, "Good morning, everyone.", "Her knee is no better.")).map(([, no]) => no)).toEqual([2]);
  });
});

describe("a tidy note, the document anybody can use", () => {
  it("stands first among the documents, before those of a profession", () => {
    expect(FORMS[0]!.id).toBe("notes");
    expect(FORMS.filter((f) => f.group === "everyone").map((f) => f.id)).toEqual(["notes"]);
  });
  it("puts what was settled, what is to be done and what is still open where a reader looks for it", async () => {
    const note = await sorted(
      "notes",
      { 1: "subject", 2: "fact_or_detail", 3: "idea_or_opinion", 4: "decided", 5: "to_do", 6: "open_question" },
      "This is about the summer trip.",
      "The cabin sleeps six.",
      "I'd rather go by train.",
      "We settled on the second week of July.",
      "Ring the cabin's owner tomorrow.",
      "Does anybody know whether it has a cooker?",
      "The lake is ten minutes away.",
    );
    expect(note).toEqual([
      ["about", 1, false],
      ["points", 2, false],
      ["points", 3, false],
      ["decided", 4, false],
      ["todo", 5, false],
      ["questions", 6, false],
      ["other", 7, false],
    ]);
  });
  it("leaves its own name out, and keeps a sentence that only begins with it", async () => {
    expect((await sorted("notes", { 2: "subject" }, "Tidy note.", "The summer trip.")).map(([, no]) => no)).toEqual([2]);
    expect((await sorted("notes", { 1: "subject", 2: "to_do" }, "Notes from the parents' evening.", "Buy a satchel.")).map(([, no]) => no)).toEqual([1, 2]);
  });
});

describe("a sentence that closes with \"it should read\"", () => {
  it.each([
    ["en", "The hearing is on 4 March, it should read.", "The hearing is on 4 March."],
    ["en", "Deposit 1,400, it should say.", "She paid it in cash."],
    ["de", "Der Termin ist am 4. März, muss es heißen.", "Sie zahlt bar."],
    ["es", "La fianza es de 1400 euros, debe decir.", "La pagó en efectivo."],
    ["fr", "Le dépôt est de 1 400 euros, il faut lire.", "Elle a payé comptant."],
    ["pt", "A caução é de 1400 reais, deve constar.", "Ela pagou em dinheiro."],
  ])("is kept as spoken and marked when nothing before it can be meant: %s %s", (language, said, next) => {
    const clean = cleanByCode(lines(said, next), language);
    expect(clean.map((l) => l.text)).toEqual([said, next]);
    expect(clean[0]!.check).toBe(true);
  });

  it.each([
    ["en", "The right knee is swollen.", "The left knee is as it should be."],
    ["en", "The right lung is clear.", "The left lung is not as clear as it should be."],
    ["en", "She signed the lease in March.", "The contract does not say what it should say."],
    ["es", "Firmó el contrato en marzo.", "El contrato no dice lo que debe decir."],
    ["pt", "Ele assinou em março.", "A cláusula 5 está como deveria ser."],
    ["de", "Das rechte Knie ist geschwollen.", "Im Vertrag steht nicht, wie es heißen sollte."],
  ])("takes nothing back when it runs on without a pause: %s %s %s", (language, first, second) => {
    const clean = cleanByCode(lines(first, second), language);
    expect(clean.map((l) => l.text)).toEqual([first, second]);
    expect(clean.some((l) => l.check)).toBe(false);
  });

  it.each([
    ["en", "The follow-up is on 9 March.", "No-show at the second visit."],
    ["fr", "Vu ce jour en consultation.", "Patient de 45 ans, non-fumeur."],
    ["fr", "Le bail date de mars.", "Elle invoque le non-respect du bail."],
  ])("takes no hyphen inside a word for a pause: %s %s %s", (language, first, second) => {
    const clean = cleanByCode(lines(first, second), language);
    expect(clean.map((l) => l.text)).toEqual([first, second]);
    expect(clean.some((l) => l.check)).toBe(false);
  });
});
