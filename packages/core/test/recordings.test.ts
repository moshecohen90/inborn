import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  allowance,
  appendLines,
  askOpening,
  askPlan,
  clock,
  closeUp,
  estimateRagTokens,
  exportRecording,
  FREE_DOCUMENTS, FREE_WRITTEN_MS, documentsLeft, nextMonth,
  isPhantom,
  leftOut,
  lineKey,
  lineAt,
  linesFromSlice,
  pauseIn,
  carryOver,
  opensWith,
  BESIDE_PAPER,
  paperBudget,
  PAGE_MS,
  pageAt,
  paperItems,
  paperLines,
  paperParagraphs,
  paperText,
  paperTitle,
  paragraphs,
  planNotes,
  readAnswer,
  readJson,
  talkItems,
  titleMessages,
  unloop,
  writeNotes,
  writePaperNotes,
  type ExportWords,
  type NotesPart,
  type TranscriptLine,
} from "../src";
import { documentXmlToText } from "../src/rag/extract/docx";
import { setsDeadline } from "../src/recordings/dates";

const talk = (texts: string[], stepMs = 5000): TranscriptLine[] => texts.map((text, i) => ({ no: i + 1, startMs: i * stepMs, endMs: i * stepMs + stepMs - 400, text }));

const visit = talk([
  "So your blood pressure is still a little high today.",
  "I would like you to take the new tablet once a day, in the morning.",
  "Start with five milligrams, and we will see how you feel.",
  "Okay, and should I stop the old one?",
  "Yes, stop the old tablets from tomorrow.",
  "Please book a blood test before you come back.",
  "Let's meet again on Thursday the 14th at 9:30.",
  "Thank you, doctor.",
]);

describe("the first long pause in a slice", () => {
  const spans = (...at: [number, number][]) => at.map(([startMs, endMs]) => ({ startMs, endMs }));

  it("is where a slice is cut, in its middle; a breath between sentences is none", () => {
    expect(pauseIn(spans([200, 4000], [4700, 9000], [10_400, 15_000]))).toBe(9700);
    expect(pauseIn(spans([200, 4000], [4900, 9000]))).toBeNull();
    expect(pauseIn(spans([3000, 9000]))).toBeNull();
    expect(pauseIn([])).toBeNull();
  });

  it("a cough before it stays with the words that follow", () => {
    expect(pauseIn(spans([100, 500], [3000, 9000], [11_000, 12_000]))).toBe(10_000);
  });
});

describe("transcript lines", () => {
  it("places the sentences of one long segment on the speech, not on the silence before it", () => {
    const lines = linesFromSlice([{ text: "First we look at the budget. Then we talk about the roof.", startMs: 0, endMs: 20_000 }], 60_000, [
      { startMs: 10_000, endMs: 13_000 },
      { startMs: 16_000, endMs: 19_000 },
    ]);
    expect(lines.map((l) => l.text)).toEqual(["First we look at the budget.", "Then we talk about the roof."]);
    expect(lines[0]!.startMs).toBe(70_000);
    expect(lines[1]!.startMs).toBeGreaterThanOrEqual(72_500);
    expect(lines[1]!.endMs).toBe(79_000);
  });

  it("joins whisper's mid-sentence segments and keeps their times", () => {
    const lines = linesFromSlice(
      [
        { text: " We could move the wall", startMs: 0, endMs: 2000 },
        { text: " about two metres.", startMs: 2000, endMs: 3500 },
        { text: " Then the kitchen fits.", startMs: 6000, endMs: 8000 },
      ],
      0,
    );
    expect(lines).toEqual([
      { startMs: 0, endMs: 3500, text: "We could move the wall about two metres." },
      { startMs: 6000, endMs: 8000, text: "Then the kitchen fits." },
    ]);
  });

  it("cuts a speaker who never stops at a comma, and keeps numbers and abbreviations whole", () => {
    const long = `${Array.from({ length: 20 }, (_, i) => `we saw room ${i}, and `).join("")}then it was 3.5 metres.`;
    const lines = linesFromSlice([{ text: long, startMs: 0, endMs: 25_000 }], 0);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.text.length <= 181)).toBe(true);
    expect(lines.map((l) => l.text).join(" ")).toContain("3.5 metres.");
  });

  it("splits Japanese and Chinese at their own full stop", () => {
    expect(linesFromSlice([{ text: "明日の会議は九時です。資料を持ってきてください。", startMs: 0, endMs: 6000 }], 0).map((l) => l.text)).toEqual(["明日の会議は九時です。", "資料を持ってきてください。"]);
  });

  it("gives Japanese said in one breath its full stops, and none where the sentence goes on", () => {
    const heard = (text: string) => linesFromSlice([{ text, startMs: 0, endMs: 25_000 }], 0).map((l) => l.text);
    expect(heard("家で測ると朝はだいたい150-90くらいだそうです時々朝に頭が重いとのこと胸の痛みはありません息切れもありません")).toEqual(["家で測ると朝はだいたい150-90くらいだそうです。", "時々朝に頭が重いとのこと胸の痛みはありません。", "息切れもありません。"]);
    expect(heard("タバコは吸いません次の診察は4週間後です血圧の記録を持ってきてもらいます")).toEqual(["タバコは吸いません。", "次の診察は4週間後です。", "血圧の記録を持ってきてもらいます。"]);
    expect(heard("家賃は月8万5千円、敷金は15万円、失礼しました、17万円を預けています")).toEqual(["家賃は月8万5千円、敷金は15万円、失礼しました、17万円を預けています。"]);
    expect(heard("家賃は月8万5000円です")).toEqual(["家賃は月8万5000円です。"]);
    expect(heard("15万円、失礼しました")).toEqual(["15万円、失礼しました"]);
    for (const whole of ["佐藤さんは契約書を持っていますが家賃の領収書はまだ見つかっていないと話していて来週もう一度探すとのこと", "大家さんから返事がありませんので来週の月曜日に内容証明を送ることにして写しを佐藤さんにも渡すとのこと"]) expect(heard(whole)).toEqual([whole]);
  });

  it("closes up the numbers the writer sets apart, only where print does", () => {
    expect(closeUp("家賃は月 8 万 5000 円、10 月 31 日まで", "ja")).toBe("家賃は月8万5000円、10月31日まで");
    expect(closeUp("押金 36,000 元，每天 5 mg", "zh-Hant")).toBe("押金36,000元，每天5 mg");
    expect(closeUp("계약은 2022 년 10 월부터, 보증금 5 천만 원, 월세 60 만 원", "ko")).toBe("계약은 2022년 10월부터, 보증금 5천만 원, 월세 60만 원");
    expect(closeUp("The rent is 1,050 pounds for 2 rooms", "en")).toBe("The rent is 1,050 pounds for 2 rooms");
    expect(closeUp("10 月 31 日", null)).toBe("10 月 31 日");
  });

  it("gives Chinese and Japanese the marks of their script, and leaves the comma inside a number", () => {
    const heard = (text: string) => linesFromSlice([{ text, startMs: 0, endMs: 9000 }], 0).map((l) => l.text).join("");
    expect(heard("押金是18,000元, 房東還沒有退還. 要寫信嗎?")).toBe("押金是18,000元，房東還沒有退還。要寫信嗎？");
    expect(heard("牆上沒有痕跡-沒有打洞, 血壓150-90, 休息3-5天")).toBe("牆上沒有痕跡，沒有打洞，血壓150-90，休息3-5天");
    expect(heard("押金是三萬四千元(抱歉)三萬六千元。")).toBe("押金是三萬四千元，抱歉，三萬六千元。");
    expect(heard("從5毫克加到10毫克(一天一次)。早餐後服用。")).toBe("從5毫克加到10毫克，一天一次。早餐後服用。");
    expect(heard("租約到期。(房子在9月30號當面交還。 房東當場沒有提到任何損壞。)押金沒有退。")).toBe("租約到期。房子在9月30號當面交還。房東當場沒有提到任何損壞。押金沒有退。");
    expect(heard("“會談記錄”。今天見面。「先不打官司。」她說「等一等」。")).toBe("會談記錄。今天見面。先不打官司。她說「等一等」。");
    expect(heard("敷金は17万円, まだ返っていません.")).toBe("敷金は17万円、まだ返っていません。");
    expect(heard("보증금은 18,000달러, 아직 못 받았습니다.")).toBe("보증금은 18,000달러, 아직 못 받았습니다.");
  });

  it("never shows a broken character or a line that is only a mark", () => {
    expect(linesFromSlice([{ text: "血壓\uFFFD正常。\uFFFD。", startMs: 0, endMs: 3000 }], 0).map((l) => l.text)).toEqual(["血壓正常。"]);
  });

  it("drops what whisper writes over silence, and keeps a real thank-you inside a sentence", () => {
    for (const t of ["Thank you for watching!", "Thanks for watching.", "Untertitelung des ZDF, 2020", "Sous-titrage Société Radio-Canada", "ご視聴ありがとうございました", "시청해주셔서 감사합니다.", "...", "[BLANK_AUDIO]"]) expect(isPhantom(t.replace(/\[.*\]/, "")), t).toBe(true);
    expect(isPhantom("Thank you, doctor, see you on Thursday.")).toBe(false);
    for (const t of ["Translation by the court is required.", "Translation by Friday.", "Gracias por verme hoy.", "구독 계약을 해지했습니다."]) expect(isPhantom(t), t).toBe(false);
  });

  it("drops a slice only when nothing in it was said", () => {
    const slice = (text: string) => linesFromSlice([{ text, startMs: 0, endMs: 6000 }], 0).map((l) => l.text);
    expect(slice("Thank you for watching!")).toEqual([]);
    expect(slice("Thank you for watching. The blood pressure is 154 over 92.").join(" ")).toContain("154 over 92");
  });

  it("collapses a decoder loop and leaves ordinary repetition", () => {
    expect(unloop("and then and then and then and then and then we left")).toBe("and then we left");
    expect(unloop("no no no, that is fine")).toBe("no no no, that is fine");
    expect(unloop(`${"I'm gonna go ahead and do this. ".repeat(6)}Then we left.`)).toBe("I'm gonna go ahead and do this. Then we left.");
    expect(unloop("Hmmmmmmmmmm, yes.")).toBe("Hm, yes.");
  });

  it("leaves a number alone however often it repeats itself", () => {
    expect(unloop("The file number is 7 7 7 7 7.")).toBe("The file number is 7 7 7 7 7.");
    expect(unloop("IBAN 00000000000000001234")).toBe("IBAN 00000000000000001234");
    expect(appendLines({ no: 1, startMs: 0, endMs: 1000, text: "Take 1.5 milligrams." }, [{ startMs: 1000, endMs: 2000, text: "Take 15 milligrams." }]).map((l) => l.text)).toEqual(["Take 15 milligrams."]);
    expect(appendLines({ no: 1, startMs: 0, endMs: 1000, text: "Take .5 milligrams." }, [{ startMs: 1000, endMs: 2000, text: "Take 5 milligrams." }]).map((l) => l.text)).toEqual(["Take 5 milligrams."]);
  });

  it("hears the end of a very long conversation as well as its beginning", () => {
    const body = titleMessages(Array.from({ length: 170 }, (_, i) => `Chapter ${i + 1} about the lease and the repairs of the house`), "en")[1]!.content;
    for (const i of [1, 85, 169]) expect(body).toContain(`- Chapter ${i} about`);
    expect(estimateRagTokens(body)).toBeLessThan(1200);
  });

  it("numbers on from the stored lines and stops a line that repeats itself", () => {
    const next = appendLines(visit[7]!, [
      { startMs: 40_000, endMs: 41_000, text: "Goodbye." },
      { startMs: 41_000, endMs: 42_000, text: "Goodbye." },
      { startMs: 42_000, endMs: 43_000, text: "Goodbye." },
    ]);
    expect(next.map((l) => l.no)).toEqual([9, 10]);
  });

  it("starts a paragraph after a pause, and finds the line at a moment", () => {
    const lines = [...talk(["One.", "Two."]), { no: 3, startMs: 30_000, endMs: 31_000, text: "Three." }];
    expect(paragraphs(lines).map((p) => p.lines.length)).toEqual([2, 1]);
    expect(lineAt(lines, 6000)?.no).toBe(2);
    expect(lineAt(lines, 29_000)?.no).toBe(2);
    expect(lineAt([], 5)).toBeNull();
    expect([clock(425_000), clock(3_729_000)]).toEqual(["7:05", "1:02:09"]);
  });
});

describe("notes", () => {
  /** The notes of a talk whose lines the model called `kinds`, in order, each with the words it shows. */
  const sorted = async (lines: TranscriptLine[], kinds: string[], language = "en") => {
    const notes = await writeNotes(lines, {
      language,
      complete: async (_m, schema) => {
        const keys = Object.keys(schema.properties as object);
        return JSON.stringify(keys[0] === "title" ? { title: "A talk" } : Object.fromEntries(keys.map((k) => [k, kinds[Number.parseInt(k, 10) - 1] ?? "talk"])));
      },
    });
    return talkItems(notes!.items, lines).map((i): [string, string, readonly number[]] => [i.kind, i.text, i.lines]);
  };

  it("are the lines somebody said, each under the kind the model gave it", async () => {
    expect(await sorted(visit, ["fact", "to_do", "to_do", "talk", "to_do", "to_do", "date", "talk"])).toEqual([
      ["point", "So your blood pressure is still a little high today.", [1]],
      ["task", "I would like you to take the new tablet once a day, in the morning.", [2]],
      ["task", "Start with five milligrams, and we will see how you feel.", [3]],
      ["task", "Okay, and should I stop the old one? Yes, stop the old tablets from tomorrow.", [4, 5]],
      ["task", "Please book a blood test before you come back.", [6]],
      ["date", "Let's meet again on Thursday the 14th at 9:30.", [7]],
    ]);
  });

  it("asks for every line by its own words, so the model can skip, move and invent none", async () => {
    const asked: string[][] = [];
    await writeNotes(visit, { language: "en", complete: async (_m, schema) => (asked.push(schema.required as string[]), "{}") });
    expect(asked.map((keys) => keys.length)).toEqual([visit.length, 1]);
    expect(asked[1]).toEqual(["title"]);
    expect(asked[0]![4]).toMatch(/^5 Yes/);
  });

  it("bring the question with a short answer, and join what goes on from it", async () => {
    const lines = talk(["Can you send the lease to her lawyer?", "Yes, by Friday.", "Good, Friday.", "The boiler was replaced in the spring by the owner."]);
    expect(await sorted(lines, ["talk", "to_do", "date", "fact"])).toEqual([
      ["task", "Can you send the lease to her lawyer? Yes, by Friday. Good, Friday.", [1, 2, 3]],
      ["point", "The boiler was replaced in the spring by the owner.", [4]],
    ]);
  });

  it("keep every errand in a box of its own, however short it is said", async () => {
    const lines = talk(["Take paracetamol.", "Drink water.", "No penicillin.", "Rest today."]);
    expect((await sorted(lines, ["to_do", "to_do", "fact", "to_do"])).filter((n) => n[0] === "task").map((n) => n[1])).toEqual(["Take paracetamol.", "Drink water. No penicillin.", "Rest today."]);
    const asked = talk(["Anything else before we close?", "Send the contract.", "Call Weber.", "Stop the aspirin."]);
    expect(await sorted(asked, ["talk", "to_do", "to_do", "to_do"])).toEqual([
      ["task", "Anything else before we close? Send the contract.", [1, 2]],
      ["task", "Call Weber.", [3]],
      ["task", "Stop the aspirin.", [4]],
    ]);
    const later = talk(["I will send the signed lease to her lawyer.", "By Friday."]);
    expect(await sorted(later, ["to_do", "to_do"])).toEqual([["task", "I will send the signed lease to her lawyer. By Friday.", [1, 2]]]);
  });

  it("never show a question as an errand without the answer it got", async () => {
    const lines = talk(["Should I keep taking the aspirin every morning?", "No.", "Shall we say the 9th at five?", "The 9th is taken by another patient, the 10th at five would work for us.", "Fine."]);
    expect(await sorted(lines, ["to_do", "talk", "date", "fact", "talk"])).toEqual([
      ["task", "Should I keep taking the aspirin every morning? No.", [1, 2]],
      ["date", "Shall we say the 9th at five? The 9th is taken by another patient, the 10th at five would work for us.", [3, 4]],
    ]);
    const edge = talk([...Array.from({ length: 15 }, (_, i) => `The witness described room number ${i + 1} of the house.`), "Should I keep taking the aspirin every morning?", "No."]);
    expect(await sorted(edge, [...Array(15).fill("talk"), "to_do", "talk"] as string[])).toEqual([["task", "Should I keep taking the aspirin every morning? No.", [16, 17]]]);
  });

  it("know a question where speech recognition left its mark out, and a statement that only sounds like one", async () => {
    const facts = async (language: string, texts: string[]) => (await sorted(talk(texts), texts.map(() => "fact"), language)).map((n) => n[1]);
    expect(await facts("zh", ["你對青黴素有沒有過敏的反應嗎。", "病人對青黴素過敏，去年住過院。"])).toEqual(["病人對青黴素過敏，去年住過院。"]);
    expect(await facts("ko", ["페니실린에 알레르기가 있으십니까.", "지난달에 병원에 다녀오셨나요", "계약서를 다시 보내 드릴까요.", "그 약은 언제부터 드시는가요."])).toEqual([]);
    const said = ["어제 저녁부터 아이가 열이 나요.", "환자는 이번 달에 병원에 안가요.", "보증금을 아직 못 받았으니까.", "약은 하루에 하나요.", "내일 병원가요.", "다음 주에 부산가요."];
    expect(await facts("ko", said)).toEqual(said);
    expect(await facts("ja", ["熱は昨日の夜からありましたが。", "ペニシリンのアレルギーはありますか。"])).toEqual(["熱は昨日の夜からありましたが。"]);
  });

  it("make nothing of a question, unless it sets a day or asks for something", async () => {
    const lines = talk(["Was the flat painted before she moved in there?", "Shall we say the 9th at five in the afternoon?", "Could you send me the signed copy of the contract?"]);
    expect(await sorted(lines, ["fact", "date", "to_do"])).toEqual([
      ["date", `${lines[1]!.text} ${lines[2]!.text}`, [2, 3]],
      ["task", lines[2]!.text, [3]],
    ]);
  });

  it("keep a deadline the model took for small talk", async () => {
    const lines = talk(["The appeal has to be filed by 14 January 2027."]);
    expect(setsDeadline(lines[0]!.text, "en")).toBe(true);
    expect(await sorted(lines, ["talk"])).toEqual([["date", lines[0]!.text, [1]]]);
  });

  it("go on over the edge of a request", async () => {
    const lines = talk([...Array.from({ length: 15 }, (_, i) => `The witness described room number ${i + 1} of the house.`), "Who pays the court fee for the appeal?", "The tenant.", "Agreed."]);
    const kinds = [...Array(16).fill("talk"), "decided", "talk"] as string[];
    expect(await sorted(lines, kinds)).toEqual([["decision", "Who pays the court fee for the appeal? The tenant.", [16, 17]]]);
  });

  it("lose no line of a long talk", async () => {
    const lines = talk(Array.from({ length: 16 * 12 }, (_, i) => (i % 16 === 7 ? `I will write to the owner about window ${i} this week.` : i === 90 ? "She is allergic to penicillin and nuts." : "We walked around the garden and looked at the old wall.")));
    const notes = await sorted(lines, lines.map((_, i) => (i % 16 === 7 ? "to_do" : "fact")));
    expect(notes.filter((n) => n[0] === "task")).toHaveLength(12);
    expect(notes.flatMap((n) => n[2])).toEqual(lines.map((l) => l.no));
  });

  it("list an errand, an appointment and a decision each in its own place when they follow a question", async () => {
    const asked = "Can you send me the signed lease?";
    for (const [says, kind] of [["And you need to pay the 400 deposit to the court by Friday.", "to_do"], ["Her knee surgery is planned for 14 March at the Hadassah hospital.", "date"], ["We settle the case with the owner for 40,000 euros.", "decided"]] as const) {
      const notes = await sorted(talk([asked, says]), ["to_do", kind]);
      expect(notes).toHaveLength(2);
      expect(notes[0]![0]).toBe("task");
      expect(notes[1]).toEqual([kind === "to_do" ? "task" : kind === "date" ? "date" : "decision", says, [2]]);
    }
    const one = talk(["Can you bring the X-rays?", "Yes, I will bring them on 14 March."]);
    expect((await sorted(one, ["to_do", "date"])).map((n) => [n[0], n[2]])).toEqual([["task", [1, 2]], ["date", [1, 2]]]);
  });

  it("keep an answer given in more than one line, or after a pause for thought", async () => {
    const aspirin = "Should I keep taking the aspirin every morning?";
    expect(await sorted(talk([aspirin, "Hmm.", "No."]), ["to_do", "talk", "talk"])).toEqual([["task", `${aspirin} Hmm. No.`, [1, 2, 3]]]);
    expect(await sorted(talk([aspirin, "The one from the hospital?", "Yes. No, stop it."]), ["to_do", "talk", "to_do"])).toEqual([["task", `${aspirin} The one from the hospital? Yes. No, stop it.`, [1, 2, 3]]]);
    const lease = ["Can you send the lease to her lawyer?", "Yes, I will send it.", "By Friday."];
    expect(await sorted(talk(lease), ["to_do", "to_do", "date"])).toEqual([["task", lease.join(" "), [1, 2, 3]]]);
  });

  it("keep a fact or a day that was asked about and confirmed", async () => {
    const allergic = talk(["Is she allergic to penicillin?", "Yes."]);
    for (const kind of ["fact", "talk"]) expect(await sorted(allergic, [kind, "talk"])).toEqual([["point", "Is she allergic to penicillin? Yes.", [1, 2]]]);
    expect(await sorted(talk(["Is the hearing on Wednesday?", "Yes."]), ["date", "talk"])).toEqual([["date", "Is the hearing on Wednesday? Yes.", [1, 2]]]);
    const history = talk(["Do you smoke?", "No.", "Any operations before?", "Yes, my appendix.", "In 2011."]);
    expect((await sorted(history, [])).map((n) => n[1])).toEqual(["Do you smoke? No.", "Any operations before? Yes, my appendix. In 2011."]);
    const resit = talk(["재시험은 어떻게 되나요?", "재시험은 12월 2일 아침 8시예요."]);
    expect((await sorted(resit, ["talk", "fact"], "ko")).map((n) => n[2])).toEqual([[1, 2]]);
  });

  it("put how often beside what, and no two errands in one box", async () => {
    for (const [language, medicine, often] of [
      ["en", "Take paracetamol.", "Twice a day."],
      ["de", "Nehmen Sie Ibuprofen.", "Alle zwölf Stunden."],
      ["fr", "Prenez du paracétamol.", "Deux fois par jour."],
      ["es", "Tome el ibuprofeno.", "Cada ocho horas."],
      ["pt", "Tome a losartana.", "Duas vezes por dia."],
      ["ja", "薬を飲んでください。", "朝と夜、食後です。"],
      ["ko", "약을 드세요.", "하루 두 번이요."],
      ["zh", "这个药要吃。", "早上和晚上，饭后。"],
    ] as const)
      expect((await sorted(talk([medicine, often]), ["to_do", "to_do"], language)).map((n) => [n[0], n[2]])).toEqual([["task", [1, 2]]]);
    const boxes = async (language: string, texts: string[]) => (await sorted(talk(texts), texts.map(() => "to_do"), language)).filter((n) => n[0] === "task").length;
    expect(await boxes("en", ["Can you send the lease?", "Can you call Weber?"])).toBe(2);
    expect(await boxes("en", ["Send the contract to the court.", "And pay them."])).toBe(2);
    expect(await boxes("ko", ["계약서를 변호사에게 보내세요.", "전화하세요."])).toBe(2);
  });

  it("say what their lines say now, after one was put right", () => {
    const items = [{ text: "", lines: [1, 2] }, { text: "", lines: [9] }];
    expect(talkItems(items, talk(["Pay 900 euros", "for the boiler."]))).toEqual([{ text: "Pay 900 euros for the boiler.", lines: [1, 2] }]);
  });

  it("reads a reply cut off by its token cap", () => {
    expect(readJson('{"items":[{"line":5},{"line":6},{"li')).toEqual({ items: [{ line: 5 }, { line: 6 }] });
    expect(readJson("I cannot do that")).toBeNull();
  });

  it("covers every line once, in parts that fit the budget", () => {
    const long = talk(Array.from({ length: 900 }, (_, i) => `Sentence number ${i} about the house and the garden wall.`));
    const { parts } = planNotes(long, 2000);
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.flat().map((l) => l.no)).toEqual(long.map((l) => l.no));
    expect(Math.min(...parts.map((p) => p.length))).toBeGreaterThan(50);
  });

  it("keeps what the person ticked and removed when the lines are sorted again", () => {
    const item = (id: string, lines: number[], more = {}) => ({ id, kind: "task" as const, text: "", lines, ...more });
    const old = [item("1", [4, 5], { done: true }), item("2", [9], { gone: true }), item("3", [12])];
    const fresh = [item("a", [5]), item("b", [8, 9]), item("c", [12]), item("d", [70])];
    expect(carryOver(old, fresh)).toEqual([{ ...fresh[0], done: true }, ...fresh.slice(1), old[1]]);
    expect(carryOver([item("1", [4], { done: true }), item("2", [9], { gone: true })], [item("a", [4, 5]), item("b", [9])])).toEqual([item("a", [4, 5]), item("2", [9], { gone: true })]);
    const twice = [{ ...item("1", [4, 5]), kind: "date" as const }, item("2", [4, 5], { gone: true })];
    expect(carryOver(twice, [{ ...item("a", [4, 5]), kind: "date" as const }, item("b", [4, 5])]).map((i) => i.id)).toEqual(["a", "2"]);
  });

  it("goes on after an interruption where it stopped, also when a line was put right meanwhile, and reads no line twice", async () => {
    const long = talk(Array.from({ length: 500 }, (_, i) => `Sentence number ${i} about the house and the garden wall.`));
    const asked: number[] = [];
    let kept: readonly NotesPart[] = [];
    const run = (lines: TranscriptLine[], requests: number) => {
      let left = requests;
      const stop = new AbortController();
      return writeNotes(lines, {
        language: "en",
        done: kept,
        signal: stop.signal,
        onPart: (p, steps) => {
          kept = [...p];
          expect(p.length).toBeLessThan(steps);
          if (!--left) stop.abort();
        },
        complete: async (_m, schema) => {
          const keys = Object.keys(schema.properties as object);
          if (keys[0] === "title") return '{"title":"\\"the garden wall\\""}';
          asked.push(...keys.map((k) => Number.parseInt(k, 10)));
          return JSON.stringify(Object.fromEntries(keys.map((k) => [k, "to_do"])));
        },
      });
    };
    expect(await run(long, 7)).toBeNull();
    const put = long.map((l) => (l.no < 40 ? { ...l, text: `${l.text} It was built by the grandfather of the present owner, who kept every bill and every letter about it.` } : l));
    const notes = await run(put, -1);
    expect(asked).toEqual(long.map((l) => l.no));
    expect(notes!.title).toBe("The garden wall");
    expect(notes!.items.flatMap((i) => i.lines)).toEqual(asked);
  });

  it("shows a line the reply left out, and has no notes when a reply cannot be read", async () => {
    const answer = (keys: string[]) => JSON.stringify(Object.fromEntries(keys.map((k) => [k, "fact"])));
    const o = (reply: (keys: string[]) => string) => ({ language: "en", complete: async (_m: unknown, schema: Record<string, unknown>) => reply(schema.required as string[]) });
    expect((await writeNotes(visit, o(answer)))!.items.length).toBeGreaterThan(4);
    expect((await writeNotes(visit, o((keys) => answer(keys.slice(1)))))!.items[0]).toMatchObject({ kind: "point", lines: [1] });
    expect(await writeNotes(visit, o((keys) => answer(keys).slice(0, -9)))).toBeNull();
  });

  it("writes nothing when stopped or when the model gives nothing usable", async () => {
    const stop = new AbortController();
    stop.abort();
    const o = { language: null, complete: async () => "sorry" };
    expect(await writeNotes(visit, { ...o, signal: stop.signal })).toBeNull();
    expect(await writeNotes(visit, o)).toBeNull();
    expect(await writeNotes([], o)).toBeNull();
  });

  it("keep the answer with what it changes, however short it is", async () => {
    for (const [language, says, but] of [
      ["en", "I will send the letter to the landlord.", "No, don't send it yet."],
      ["en", "We accept the offer of 40,000.", "No, we don't."],
      ["de", "Ich schicke dem Vermieter die Kündigung.", "Nein, noch nicht."],
      ["es", "Le mando el contrato mañana.", "No, no lo mande todavía."],
      ["ja", "示談の申し出は受けます。", "いいえ、受けません。"],
      ["ko", "계약서를 상대방에게 보내겠습니다.", "아니요, 아직 보내지 마세요."],
    ] as const)
      expect((await sorted(talk([says, but]), ["to_do", "talk"], language)).map((n) => n[2])).toEqual([[1, 2]]);
    const day = ["The next appointment is on Tuesday at ten.", "Sorry, Wednesday."];
    expect((await sorted(talk(day), ["date", "talk"])).map((n) => [n[0], n[2]])).toEqual([["date", [1, 2]]]);
    const warfarin = ["Should I stop the warfarin before the operation?", "That's a good question, let me look at your chart first.", "One moment.", "No, keep taking it."];
    expect(await sorted(talk(warfarin), ["to_do", "talk", "talk", "talk"])).toEqual([["task", warfarin.join(" "), [1, 2, 3, 4]]]);
  });

  it("put a dose said on a line of its own with its medicine", async () => {
    for (const [language, medicine, dose] of [
      ["en", "Take the metoprolol.", "One tablet."],
      ["de", "Nehmen Sie das Metoprolol.", "Eine halbe Tablette."],
      ["es", "Tome enalapril.", "Diez miligramos."],
      ["ja", "アムロジピンを飲んでください。", "5ミリです。"],
      ["ko", "암로디핀을 드세요.", "5밀리그램이요."],
    ] as const)
      expect((await sorted(talk([medicine, dose]), ["to_do", "fact"], language)).map((n) => [n[0], n[2]])).toEqual([["task", [1, 2]]]);
  });

  it("list what they passed over, amounts and days first, and no question or nod", () => {
    const left = (texts: string[], noted: number[] = [], language = "en") => leftOut(talk(texts), { items: noted.map((no) => ({ lines: [no] })) }, language).map((l) => l.no);
    expect(left(["We lower it to 10 mg.", "She does not want to go to court yet.", "The test is on 14 January at 9:30.", "How are you?", "Okay."], [1])).toEqual([3, 2]);
    expect(left(["I'm allergic to penicillin.", "Hello.", "Yes."])).toEqual([1]);
    expect(left(["We accept.", "But not about the settlement."], [1])).toEqual([2]);
    expect(left(["Er nimmt keine Medikamente ein.", "Ja."], [], "de")).toEqual([1]);
    expect(left(["Le advertí que no firme ninguna renuncia."], [], "es")).toEqual([1]);
    expect(left(["ペニシリンで発疹が出たことがあります。", "はい。"], [], "ja")).toEqual([1]);
    expect(left(["他對花生過敏。", "好。"], [], "zh")).toEqual([1]);
    expect(left(["아침에 한 알 드세요."], [], "ko")).toEqual([1]);
    expect(left(["We give her 10 mg of ramipril.", "And the bisoprolol is 10 mg as well."], [1, 2])).toEqual([]);
  });
});

const letter = [
  "Stadtwerke Nord\nMarket Street 4\n\nDear customer,\n\nyour yearly bill came to 312.40 euros. We ask you to pay the amount by 15 Janu-\nary 2027 to the account printed below. You can also pay it in three equal parts\nif you tell us before that day.",
  "Your meter was read on 2 December.\n\n- Old reading: 40 118\n- New reading: 43 902",
];

describe("a paper", () => {
  it("joins printed lines into paragraphs and keeps an address, a list and a broken word apart", () => {
    expect(paperParagraphs(letter[0]!)).toEqual([
      "Stadtwerke Nord",
      "Market Street 4",
      "Dear customer,",
      "your yearly bill came to 312.40 euros. We ask you to pay the amount by 15 January 2027 to the account printed below. You can also pay it in three equal parts if you tell us before that day.",
    ]);
    expect(paperParagraphs(letter[1]!)).toEqual(["Your meter was read on 2 December.", "- Old reading: 40 118", "- New reading: 43 902"]);
  });

  it("never runs two sums, dates or medicines of a list into one line, however short the lines around them are", () => {
    expect(paperParagraphs("下記の金額を差し引きます。\nリビングの壁紙の張り替え 104,000円\n寝室の壁紙の張り替え 66,000円")).toEqual(["下記の金額を差し引きます。", "リビングの壁紙の張り替え 104,000円", "寝室の壁紙の張り替え 66,000円"]);
    expect(paperParagraphs("2027년 1월 15일: 3,000만 원\n2027년 2월 28일: 2,000만 원")).toHaveLength(2);
    expect(paperParagraphs("Cleaning of the flat £720.00\nA new kitchen blind £330.00\nPlease write to me by then")).toHaveLength(3);
    expect(paperParagraphs("amlodipine 5 mg 하루 1회 아침, 30일\nmetformin 850 mg 하루 2회 식후, 90일")).toHaveLength(2);
    expect(paperParagraphs("We looked at the flat on 14 October 2026\nand found that the blind of 2024\nwas worn but whole.")).toHaveLength(1);
  });

  it("numbers its sentences and knows the page of each, also for a page added later", () => {
    const first = paperLines([letter[0]!]);
    const more = paperLines([letter[1]!], { pages: 1, lines: first.length });
    expect(more[0]).toMatchObject({ no: first.length + 1, text: "Your meter was read on 2 December." });
    expect(first.map((l) => pageAt(l.startMs))).toEqual(first.map(() => 1));
    expect(more.map((l) => pageAt(l.startMs))).toEqual(more.map(() => 2));
    const shown = paperText([...first, ...more]);
    expect(shown.map((p) => p.page)).toEqual([1, 1, 1, 1, 2, 2, 2]);
    expect(shown[3]!.lines).toHaveLength(3);
  });

  /** The model's reply: a kind for every line it was shown, "fact" unless the test names another. */
  const kindsOf = (named: Record<number, string> = {}) => (user: string) => JSON.stringify(Object.fromEntries([...user.matchAll(/^(\d+)\| (.*)$/gm)].map(([, no, text]) => [lineKey({ no: Number(no), text: text! }), named[Number(no)] ?? "fact"])));

  const sorted = (lines: TranscriptLine[], reply: (user: string) => string, asked: string[] = []) =>
    writePaperNotes(lines, {
      language: "en",
      complete: async (m) => {
        asked.push(m.at(-1)!.content);
        return reply(m.at(-1)!.content);
      },
    });

  it("has its own sentences as notes: the model says what each line is, and every one of them is kept", async () => {
    const lines = paperLines(letter);
    const pay = lines.find((l) => l.text.includes("15 January"))!;
    const asked: string[] = [];
    const notes = (await sorted(lines, kindsOf({ [pay.no]: "must_do", 99: "deadline" }), asked))!;
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(`${pay.no}| ${pay.text}`);
    expect(notes.items.every((i) => i.text === "")).toBe(true);
    const shown = paperItems(notes.items, lines);
    expect(shown.filter((i) => i.kind === "task").map((i) => i.text)).toEqual([pay.text]);
    expect(shown.filter((i) => i.kind !== "task").map((i) => i.kind)).toEqual(["point", "point", "point", "point", "point"]);
    expect(shown.map((i) => i.text)).toEqual(lines.slice(3).map((l) => l.text));
    const corrected = lines.map((l) => (l === pay ? { ...l, text: "Pay by 16 January." } : l));
    expect(paperItems(notes.items, corrected).find((i) => i.kind === "task")!.text).toBe("Pay by 16 January.");
  });

  it("keeps a list with the words that open it, and leaves letterhead, headings and the closing name out", async () => {
    const lines = paperLines(["Muebles del Centro, S.A.\n\nPurchase agreement\n\n1. Payment\n\nThe price is paid in two parts:\n\n- 4,000 euros on signing\n\n- 6,000 euros on delivery\n\n2. Keys\n\nThe seller keeps the keys until then.\n\nAna Ruiz"]);
    const notes = (await sorted(lines, kindsOf()))!;
    expect(notes.title).toBe("Purchase agreement");
    expect(paperItems(notes.items, lines).map((i) => i.text)).toEqual(["The price is paid in two parts: 4,000 euros on signing; 6,000 euros on delivery", "The seller keeps the keys until then."]);
  });

  it("asks about every line it will show, so none can be passed over, with room to answer for each", async () => {
    const lines = paperLines(letter);
    let schema: { required?: string[] } = {};
    let room = 0;
    const notes = (await writePaperNotes(lines, { language: "en", complete: async (m, s, maxTokens) => ((schema = s), (room = maxTokens), kindsOf()(m.at(-1)!.content)) }))!;
    expect(schema.required!.map((key) => Number.parseInt(key, 10))).toEqual(notes.items.map((i) => i.lines[0]));
    expect(room).toBeGreaterThan(notes.items.length * 20);
  });

  it("puts what has to be done, a booked visit, a deadline and a decision under their own headings, and the rest below", async () => {
    const said = ["Bring your insurance card.", "Ward visit: Monday, 9:30.", "The form has to be here by Friday.", "We do not accept the damage to the door.", "You were seen on 3 May.", "The tenant is liable for loss of the keys.", "The rent is 900 euros."];
    const lines = said.map((text, i) => ({ no: i + 1, startMs: i, endMs: i, text }));
    const notes = (await sorted(lines, kindsOf({ 1: "must_do", 2: "appointment", 3: "deadline", 4: "decided", 5: "happened", 6: "explained", 7: "a kind nobody asked for" })))!;
    expect(notes.items.map((i) => i.kind)).toEqual(["task", "date", "date", "decision", "point", "point", "point"]);
  });

  it("knows the headings of a Chinese contract, and keeps a numbered sentence as a note", async () => {
    const lines = paperLines(["房屋租賃契約\n\n一、當事人\n\n出租人為林女士。\n\n二、租金\n\n租金每月一萬八千元。\n\n三、承租人應於每月一日前付款。"]);
    const notes = (await sorted(lines, kindsOf()))!;
    expect(paperItems(notes.items, lines).map((i) => i.text)).toEqual(["出租人為林女士。", "租金每月一萬八千元。", "三、承租人應於每月一日前付款。"]);
  });

  it("keeps every row of a numbered list", async () => {
    const lines = paperLines(["Dear Ms Bell,\n\nPlease bring to the meeting:\n\n1. Passport\n\n2. Bank statement\n\n3. Signed lease\n\nWe look forward to seeing you."]);
    const notes = (await sorted(lines, kindsOf()))!;
    expect(paperItems(notes.items, lines).map((i) => i.text)).toContain("Please bring to the meeting: 1. Passport; 2. Bank statement; 3. Signed lease");
  });

  it("shows what has to be done by a day under \"By when\", also when the model saw only a point in it", async () => {
    const kinds = async (language: string, ...said: string[]) => {
      const lines = said.map((text, i) => ({ no: i + 1, startMs: i, endMs: i, text }));
      const notes = (await writePaperNotes(lines, { language, complete: async (m) => kindsOf()(m.at(-1)!.content) }))!;
      return lines.map((l) => notes.items.find((i) => i.lines.includes(l.no))?.kind);
    };
    expect(await kinds("en", "Please pay GBP 2,346.80 no later than 27 November 2026.", "If you dispute any part of this invoice, tell us in writing within 14 days of its date.", "The lease runs from 1 March 2026 to 28 February 2027.")).toEqual(["date", "date", "point"]);
    expect(await kinds("de", "Bitte zahlen Sie bis zum 27. November 2026.", "Die Mietzeit läuft vom 1. März 2026 bis 28. Februar 2027.")).toEqual(["date", "point"]);
    expect(await kinds("es", "Tiene un plazo de 15 días para recurrir esta decisión.", "El contrato va del 1 de marzo de 2026 hasta el 28 de febrero de 2027.")).toEqual(["date", "point"]);
    expect(await kinds("fr", "Vous pouvez contester cette facture sous 15 jours.", "Le bail court du 1er mars 2026 jusqu’au 28 février 2027.")).toEqual(["date", "point"]);
    expect(await kinds("pt-BR", "Pague a fatura até o dia 27 de novembro.", "O contrato vale de 1 de março de 2026 até 28 de fevereiro de 2027.")).toEqual(["date", "point"]);
    expect(await kinds("ja", "2026年11月27日までにお支払いください。", "2026年3月1日から2027年2月28日まで有効です。")).toEqual(["date", "point"]);
    expect(await kinds("ko", "2026년 11월 27일까지 납부해 주십시오.", "계약 기간은 2026년 3월 1일부터 2027년 2월 28일까지입니다.")).toEqual(["date", "point"]);
    expect(await kinds("zh", "請於2026年11月27日前繳納費用。", "租期自2026年3月1日至2027年2月28日。")).toEqual(["date", "point"]);
  });

  it.each([
    ["en", "Payment is due within 14 days of receipt.", "The wound healed within 10 days."],
    ["de", "Bitte überweisen Sie den vom Mieter geschuldeten Betrag bis zum 27. November 2026.", "Er war bis zum 3. Mai 2026 in stationärer Behandlung."],
    ["es", "El pago del alquiler debe hacerse hasta el 5 de mayo de 2026.", "Estuvo ingresado hasta el 3 de mayo de 2026."],
    ["fr", "Le règlement du solde doit parvenir jusqu'au 5 mai 2026.", "Il a été hospitalisé jusqu'au 3 mai 2026."],
    ["pt", "O pagamento do valor de R$ 300 deve ser feito até 5 de maio de 2026.", "Ficou internado até 3 de maio de 2026."],
    ["ja", "5月3日から有効な書類を5月20日までに提出してください。", "5月3日まで入院していた。"],
    ["ko", "통지일부터 14일 이내에 이의를 제기할 수 있습니다.", "5월 3일까지 입원했습니다."],
    ["zh", "請自收到通知之日起14天內提出異議。", "請於5月3日前來門診。"],
    ["en", "Follow-up in clinic within two weeks.", "The swelling settled within two weeks."],
    ["en", "The tenant agrees to vacate the premises within 30 days.", "He was discharged home within 3 days."],
    ["en", "Send the signed copy back within 10 days.", "The signed copy was sent back within 10 days."],
    ["de", "Widerspruch innerhalb von vier Wochen nach Zustellung.", "Die Schwellung ging innerhalb von zwei Wochen zurück."],
    ["de", "Der Mieter hat die Wohnung bis zum 31. Mai 2026 zu räumen.", "Er hat bis zum 3. Mai 2026 gearbeitet."],
    ["es", "Contra esta resolución cabe recurso en el plazo de 20 días.", "La fiebre cedió dentro de los 3 días."],
    ["fr", "Un recours est possible dans un délai de 30 jours.", "La fièvre a cédé sous 3 jours."],
    ["pt", "Cabe recurso no prazo de 15 dias.", "A febre cedeu dentro de 3 dias."],
    ["ja", "30日以内に明け渡すこと。", "過去7日以内に発熱なし。"],
    ["ko", "2주 이내에 재진.", "증상은 3일 이내에 사라졌다."],
    ["zh", "請於5月7日前來電確認。", "他於3天內康復。"],
    ["zh", "兩週內複診。", "過去14天內曾出國。"],
  ])("tells a deadline from what is over in %s: %s", (language, due, over) => {
    expect([setsDeadline(due, language), setsDeadline(over, language)]).toEqual([true, false]);
  });

  it("is titled by its subject or its heading, never by a clause or the closing name, and keeps the title it has when it names none", () => {
    const title = (page: string) => paperTitle(paperLines([page]));
    expect(title("Hill & Partners\n\n18 Mill Lane\n\nDear Ms Bell,\n\nRe: Deposit for Mill Lane\n\nWe hold the deposit.")).toBe("Deposit for Mill Lane");
    expect(title("NOTICE OF RENT INCREASE\n\nDear Ms Bell,\n\nThe rent goes up on 1 May as agreed.")).toBe("NOTICE OF RENT INCREASE");
    expect(title("Nordlicht GmbH\n\n3. Mahnung\n\nBitte zahlen Sie den offenen Betrag bis Freitag.")).toBe("3. Mahnung");
    expect(title("Dear Ms Bell,\n\nThe rent goes up on 1 May as agreed.\n\nTom Hill")).toBe("");
  });

  it("goes on where it stopped, part by part, and has no notes when a reply cannot be read", async () => {
    const lines = talk(Array.from({ length: 200 }, (_, i) => `Clause ${i + 1}: the tenant pays the repair of the garden wall within thirty days.`));
    const asked: string[] = [];
    const all = (await sorted(lines, kindsOf(), asked))!;
    expect(asked.length).toBeGreaterThan(5);
    expect(all.items.map((i) => i.lines)).toEqual(lines.map((l) => [l.no]));
    let kept: readonly NotesPart[] = [];
    let calls = 0;
    const complete = async (m: { content: string }[]) => (++calls > 2 ? "no" : kindsOf()(m.at(-1)!.content));
    expect(await writePaperNotes(lines, { language: "en", complete, onPart: (read) => void (kept = [...read]) })).toBeNull();
    expect(kept).toHaveLength(2);
    calls = -1000;
    const rest = (await writePaperNotes(lines, { language: "en", complete, done: kept }))!;
    expect(calls).toBe(-1000 + asked.length - 2);
    expect(rest.items).toEqual(all.items);
  });

  it("is exported with pages where a recording has minutes", () => {
    const lines = paperLines(letter);
    const due = lines.find((l) => l.text.includes("15 January"))!;
    const words: ExportWords = { tasks: "To do", decisions: "Decided", dates: "By when", points: "The rest", transcript: "The text", aiNotice: "Sorted by AI.", page: (n) => `p. ${n}` };
    const file = exportRecording(
      {
        recording: { title: "Power bill", createdAt: Date.UTC(2026, 11, 24, 9), durationMs: 2 * PAGE_MS, origin: "paper", language: "en" },
        notes: { items: [{ id: "a", kind: "task", text: due.text, lines: [due.no] }, { id: "b", kind: "point", text: lines[3]!.text, lines: [lines[3]!.no] }] },
        lines,
        words,
      },
      "text",
    );
    expect(file.body).toContain(`- ${due.text} (p. 1)`);
    expect(file.body).not.toContain("The rest");
    expect(file.body).toContain("p. 2\nYour meter was read on 2 December.");
    expect(file.body).not.toContain("0:0");
  });
});

describe("questions", () => {
  const source = { recordingId: "a", title: "Doctor", when: "2 May", lines: visit };

  it("answers from numbered lines and gives back the lines to tap", () => {
    const plan = askPlan("When do I come back?", [source], "en")!;
    expect(plan.refs).toHaveLength(8);
    expect(plan.messages[1]!.content).toContain("[7] Let's meet again on Thursday the 14th at 9:30.");
    const a = readAnswer("You meet again on Thursday the 14th at 9:30 [7]. Book a blood test first [6], [99].", plan.refs);
    expect(a.text).toBe("You meet again on Thursday the 14th at 9:30. Book a blood test first.");
    expect(a.sources.map((l) => l.no)).toEqual([7, 6]);
  });

  it("names the language of the answer last, where the model still remembers it", () => {
    const last = (language: string | null) => askPlan("Wann komme ich wieder?", [source], language)!.messages[1]!.content.split("\n").pop();
    expect(last("de")).toBe("Answer in German.");
    expect(last("pt-BR")).toBe("Answer in Portuguese.");
    expect(last("zh-Hant")).toBe("Answer in Chinese (Traditional).");
    expect(last(null)).toBe("Question: Wann komme ich wieder?");
  });

  it("tells the model that what the lines leave out is not known", () => {
    expect(askPlan("Were there witnesses?", [source], "en")!.messages[0]!.content).toContain("never say that it did not happen");
  });

  it("says a sum in the money the line gives it", () => {
    const plan = askPlan("When do we meet, and what comes first?", [source], "en")!;
    const line = { ...plan.refs[0]!, text: "On signing, the Tenant pays a security deposit of $2,500." };
    expect(readAnswer(`Die Kaution beträgt 2.500 Euro [${line.no}].`, [line])).toMatchObject({ text: "Die Kaution beträgt $2,500.", sources: [line] });
  });

  it("reads two lines cited in one bracket", () => {
    const plan = askPlan("When do we meet, and what comes first?", [source], "en")!;
    const a = readAnswer("You meet on Thursday the 14th at 9:30 after a blood test [6, 7].", plan.refs);
    expect(a.text).toBe("You meet on Thursday the 14th at 9:30 after a blood test.");
    expect(a.sources.map((l) => l.no)).toEqual([6, 7]);
  });

  it("takes out marks in a row together with the commas and the word that join them", () => {
    const { refs } = askPlan("What should she bring?", [source], "en")!;
    const said = (reply: string) => readAnswer(reply, refs).text;
    expect(said("She brings her splint and a list of the tablets she takes [5], [6], and [7].")).toBe("She brings her splint and a list of the tablets she takes.");
    expect(said("Her splint [5] and [6], the diary [7], and a list [8].")).toBe("Her splint, the diary, and a list.");
    expect(said("Sie bringt die Schiene mit [5] und [6].")).toBe("Sie bringt die Schiene mit.");
    expect(said("Elle apporte son attelle [5], [6] et [7].")).toBe("Elle apporte son attelle.");
    expect(said("装具と日誌を持ってきます[5]、[6]と[7]。")).toBe("装具と日誌を持ってきます。");
    expect(said("She takes it [5], [6], and [7")).toBe("She takes it");
    expect(readAnswer("Thursday at 9:30, after a blood test [6], and [7].", refs).sources.map((l) => l.no)).toEqual([6, 7]);
  });

  it("keeps a cited reply that says nothing by itself, with the line it replies to", () => {
    const party = talk(["The flour costs more again.", "Did we decide about the Christmas party?", "Not today.", "Okay, let's open."]);
    const plan = askPlan("What was decided about the Christmas party?", [{ ...source, lines: party }], "en")!;
    const a = readAnswer("The Christmas party was not decided on that day. [3]", plan.refs);
    expect(a.sources.map((l) => l.no)).toEqual([2, 3]);
    expect(readAnswer("The Christmas party was not decided on that day. [4]", plan.refs).sources).toEqual([]);
  });

  it("shows no source under a reply that cites everything", () => {
    const plan = askPlan("What did the blood test cost?", [source], "en")!;
    const all = plan.refs.map((_, i) => `[${i + 1}]`).join(" ");
    expect(readAnswer(`The recording does not say what the test cost. ${all}`, plan.refs).sources).toEqual([]);
    expect(readAnswer("Thursday the 14th at 9:30, after a blood test. [6] [7]", plan.refs).sources).toHaveLength(2);
  });

  it("finds the matching lines when everything does not fit", () => {
    const filler = talk(Array.from({ length: 800 }, (_, i) => `We talked for a while about the weather in week ${i}.`));
    const plan = askPlan("How much is the boiler?", [{ ...source, lines: filler }, { recordingId: "b", title: "Plumber", when: "3 May", lines: talk(["The new boiler would cost 1,900 euros."]) }], null)!;
    expect(plan.refs.map((r) => r.recordingId)).toContain("b");
    expect(plan.refs.length).toBeLessThan(400);
    expect(askPlan("Zanzibar?", [{ ...source, lines: filler }], null)).toBeNull();
  });

  it("reads what was said around a match, in the same recording and within the budget", () => {
    const chat = (n: number) => Array.from({ length: n }, (_, i) => `We talked for a while about the garden in week ${i}.`);
    const quote = talk([...chat(300), "So, about the boiler.", "The plumber came on Monday.", "He wants nineteen hundred for it.", ...chat(300)]);
    const plan = askPlan("What did we say about the boiler?", [{ ...source, lines: talk(chat(5)) }, { recordingId: "b", title: "House", when: "3 May", lines: quote }], "en", { budget: 1200 })!;
    expect(plan.refs.map((r) => r.text)).toContain("He wants nineteen hundred for it.");
    expect(plan.refs.length).toBeGreaterThan(30);
    expect(plan.refs.reduce((n, l) => n + estimateRagTokens(l.text) + 6, 0)).toBeLessThanOrEqual(1200);
    const boiler = plan.refs.filter((r) => r.recordingId === "b").map((r) => r.no);
    expect(boiler).toEqual([...boiler].sort((x, y) => x - y));
  });

  it("hands on the question before with its answer, its markers on the lines as they are numbered now", () => {
    const first = askPlan("When do I come back?", [source], "en")!;
    const before = { question: "When do I come back?", reply: "Thursday the 14th at 9:30 [7]. After a blood test [6, 99].", refs: first.refs };
    const only = { ...source, lines: visit.slice(4) };
    const plan = askPlan("And at what time?", [only], "en", { before })!;
    expect(plan.messages[1]!.content.split("\n\n").slice(1)).toEqual([
      "The question before: When do I come back?\nIts answer: Thursday the 14th at 9:30 [3]. After a blood test [2].",
      "Question: And at what time?\nAnswer in English.",
    ]);
    expect(askPlan("When do I come back?", [source], "en", { before: null })!.messages).toEqual(first.messages);
  });

  it("all open alike about one short recording, so its lines can be read before the first is asked", () => {
    const opening = askOpening([source], "en")!;
    const first = askPlan("When do I come back?", [source], "en")!;
    const next = askPlan("And at what time?", [source], "en", { before: { question: "When do I come back?", reply: "On the 14th [7].", refs: first.refs } })!;
    expect([first, next].map((p) => opensWith(p.messages, opening))).toEqual([true, true]);
    expect(opening[1]!.content.endsWith(`[8] ${visit[7]!.text}\n\n`)).toBe(true);
    expect(opensWith(askPlan("Wann?", [source], "de")!.messages, opening)).toBe(false);
    expect(opensWith(askPlan("When?", [{ ...source, lines: visit.slice(1) }], "en")!.messages, opening)).toBe(false);
    expect(askOpening([{ ...source, lines: talk(Array.from({ length: 300 }, (_, i) => `We talked about the garden in week ${i}.`)) }], "en")).toBeNull();
    expect(askOpening([], "en")).toBeNull();
  });

  it("reads less of a paper at once when its letters take more of the writer's tokens", () => {
    const paper = (text: string) => [{ ...source, lines: talk([text]) }];
    expect(paperBudget(paper("The tenant pays on the first of the month."), 5120, 8192)).toBe(4654);
    expect(paperBudget(paper("La locataire paie le premier du mois, à l'avance."), 5120, 8192)).toBe(4654);
    for (const text of ["承租人應於每月一日前支付租金。", "賃借人は毎月1日に家賃を支払います。", "임차인은 매월 1일에 임대료를 지급합니다.", "Арендатор платит первого числа."]) expect(paperBudget(paper(text), 6000, 8192)).toBe(4000);
  });

  it("reads less of a paper at once on a phone that has less memory for it", () => {
    const paper = [{ ...source, lines: talk(["The tenant pays on the first of the month."]) }];
    expect(paperBudget(paper, 5120, 4096)).toBe(Math.floor((4096 - BESIDE_PAPER) / 1.1));
    expect(paperBudget(paper, 5120, 512)).toBe(0);
  });

  it("looks beside the last answer when a question names nothing itself", () => {
    const chat = (n: number) => Array.from({ length: n }, (_, i) => `We talked for a while about the garden in week ${i}.`);
    const long = { ...source, lines: talk([...chat(300), "The new boiler was agreed.", "Nineteen hundred, paid in two parts.", ...chat(300)]) };
    const first = askPlan("Was the boiler agreed?", [long], "en")!;
    const at = first.refs.findIndex((r) => r.text === "The new boiler was agreed.") + 1;
    const before = { question: "Was the boiler agreed?", reply: `Yes, it was agreed [${at}].`, refs: first.refs };
    expect(askPlan("Zanzibar?", [long], "en")).toBeNull();
    expect(askPlan("Zanzibar?", [long], "en", { before })!.refs.map((r) => r.text)).toContain("Nineteen hundred, paid in two parts.");
  });
});

describe("the free part", () => {
  it("writes half an hour, a little more when it ends just after, and everything on Premium", () => {
    expect(allowance("free", 20 * 60_000)).toEqual({ writtenMs: 20 * 60_000, lockedMs: 0 });
    expect(allowance("free", 32 * 60_000).lockedMs).toBe(0);
    expect(allowance("free", 75 * 60_000)).toEqual({ writtenMs: FREE_WRITTEN_MS, lockedMs: 45 * 60_000 });
    expect(allowance("pro", 75 * 60_000).lockedMs).toBe(0);
  });
});

describe("the free documents of a month", () => {
  const made = { a: "2026-12", b: "2027-01", c: "2027-01" };
  it("counts what was made in this month of the phone's calendar, and has no limit on Premium", () => {
    expect(documentsLeft("free", made, new Date(2027, 0, 1).getTime())).toBe(FREE_DOCUMENTS - 2);
    expect(documentsLeft("free", made, new Date(2026, 11, 31, 23, 59).getTime())).toBe(FREE_DOCUMENTS - 1);
    expect(documentsLeft("free", Object.fromEntries(Array.from({ length: 25 }, (_, i) => [i, "2027-01"])), new Date(2027, 0, 9).getTime())).toBe(0);
    expect(documentsLeft("pro", made, new Date(2027, 0, 1).getTime())).toBeNull();
  });
  it("names the day they start again, over the end of a year too", () => {
    expect(new Date(nextMonth(new Date(2026, 11, 28, 15).getTime()))).toEqual(new Date(2027, 0, 1));
  });
});

describe("exports", () => {
  const words: ExportWords = { tasks: "Next steps", decisions: "Decisions", dates: "Dates", points: "Good to know", transcript: "Transcript", aiNotice: "AI on this phone picked and sorted these sentences.", page: (n) => `p. ${n}` };
  const input = {
    recording: { title: "Doctor <visit> & tests", createdAt: new Date(2026, 4, 2, 9, 30).getTime(), durationMs: 40_000, origin: "mic" as const, language: "en" },
    notes: { items: [{ id: "1", kind: "task" as const, text: "Book a blood test.", lines: [6], done: true }] },
    lines: visit,
    words,
  };

  it("writes plain text with the moment each step was said", () => {
    const f = exportRecording(input, "text");
    expect(f.filename).toBe("Doctor-visit-tests.txt");
    expect(f.body).toContain("Next steps\n✓ Book a blood test. (0:25)");
    expect(f.body).toContain(words.aiNotice);
    expect(exportRecording({ ...input, notesOnly: true }, "text").body).not.toContain("Transcript");
  });

  it("writes a Word file our own reader opens", () => {
    const f = exportRecording(input, "docx");
    const text = documentXmlToText(new TextDecoder().decode(unzipSync(f.body as Uint8Array)["word/document.xml"]!));
    expect(text).toContain("Doctor <visit> & tests");
    expect(text).toContain("Book a blood test.");
    expect(text).toContain("once a day, in the morning");
  });

  const dictated: TranscriptLine[] = [
    { ...visit[0]!, text: "Um, meeting with Mrs Hart.", clean: "Meeting with Mrs Hart." },
    { ...visit[1]!, text: "New paragraph.", clean: "" },
    { ...visit[2]!, text: "She wants to settle." },
    { ...visit[3]!, text: "Limit is, no, 40,000 euros.", clean: "Limit is 40,000 euros." },
  ];
  const note = { ...input, recording: { ...input.recording, title: "Hart", origin: "dictation" as const }, notes: null, lines: dictated };

  it("sends a dictation as the clean text, without a heading, times or a mark", () => {
    const body = exportRecording(note, "text").body as string;
    expect(body).toMatch(/^Hart\n[^\n]+\n\nMeeting with Mrs Hart\.\n\nShe wants to settle\. Limit is 40,000 euros\.\n$/);
    const srt = exportRecording(note, "srt").body as string;
    expect(srt).toContain("\nMeeting with Mrs Hart.\n");
    expect(srt).not.toContain("Um,");
  });

  const form = {
    name: "Attendance note",
    sections: [
      { title: "Matter", items: [] },
      { title: "Facts", items: [{ text: "Meeting with Mrs Hart.", lines: [1] }, { text: "She wants to settle.", lines: [2, 3] }, { text: "Limit is 40,000 euros.", lines: [9] }] },
    ],
  };

  it("sends the document alone: headings that hold something, its sentences as prose", () => {
    const body = exportRecording({ ...note, form }, "text").body as string;
    expect(body).toContain("Hart\nAttendance note · ");
    expect(body).toContain("Facts\nMeeting with Mrs Hart. She wants to settle.\n\nLimit is 40,000 euros.\n");
    expect(body).not.toContain("Matter");
    expect(body).not.toContain("Um,");
    expect(body).not.toContain(words.aiNotice);
  });

  it("says in the file that a model sorted the notes, and marks none of it as text a model wrote", () => {
    const paper = { ...input, recording: { ...input.recording, origin: "paper" as const } };
    for (const [o, told] of [[input, true], [paper, true], [note, false], [{ ...note, form }, false]] as const) {
      const parts = unzipSync(exportRecording(o, "docx").body as Uint8Array);
      const page = exportRecording(o, "html").body as string;
      expect(documentXmlToText(new TextDecoder().decode(parts["word/document.xml"]!)).includes(words.aiNotice)).toBe(told);
      expect(page.includes(words.aiNotice)).toBe(told);
      expect(page).not.toContain("trainedAlgorithmicMedia");
      expect(Object.keys(parts)).not.toContain("docProps/custom.xml");
    }
  });

  it("keeps a paragraph that was asked for inside a line, in every kind of file", () => {
    const said = { ...note, lines: [{ ...visit[0]!, text: "He called new paragraph he paid.", clean: "He called.\nHe paid." }] };
    expect(exportRecording(said, "text").body).toContain("He called.\nHe paid.");
    expect(exportRecording(said, "html").body).toContain("He called.<br>He paid.");
    expect(new TextDecoder().decode(unzipSync(exportRecording(said, "docx").body as Uint8Array)["word/document.xml"]!)).toContain("He called.</w:t><w:br/><w:t");
    expect(exportRecording(said, "srt").body).toContain("He called. He paid.");
  });

  it("joins Japanese sentences without a space", () => {
    const lines = talk(["本日面談しました。", "期限は五月二日です。"]);
    expect(exportRecording({ ...note, lines }, "text").body).toContain("本日面談しました。期限は五月二日です。");
  });

  it("escapes the printed page and writes subtitles that never overlap", () => {
    expect(exportRecording(input, "html").body).toContain("<h1>Doctor &lt;visit&gt; &amp; tests</h1>");
    const srt = exportRecording({ ...input, lines: [{ no: 1, startMs: 0, endMs: 9000, text: "One" }, { no: 2, startMs: 3_661_040, endMs: 3_661_040, text: "Two" }] }, "srt").body as string;
    expect(srt).toContain("1\n00:00:00,000 --> 00:00:09,000\nOne\n\n2\n01:01:01,040 --> 01:01:01,740\nTwo\n");
  });
});
