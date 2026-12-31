import { describe, expect, it } from "vitest";
import { askOpening, askPlan } from "../src/recordings/ask";
import { filledPage, filledPicture, type FormField, type FormLine, type FormPage } from "../src/recordings/filledForm";
import { findOnPage } from "../src/recordings/findOnPage";
import { paperLines } from "../src/recordings/paper";
import forms from "./fixtures/filled-forms.json";

const HEADING = "What was filled in:";

type RawLine = [string, number, number, number, number, [string, number, number][]];
type RawField = [FormField["kind"], string, boolean | null, string, number, number, number, number, number];
/* Public United States government forms, filled in with invented people. */
const pages = Object.entries(forms as unknown as Record<string, { page: number; lines: RawLine[]; fields: RawField[] }[]>).flatMap(([name, all]) =>
  all.map((p) => ({
    name: `${name} page ${p.page}`,
    page: {
      lines: p.lines.map(([text, x, y, width, height, words]) => ({ text, x, y, width, height, words: words.map(([t, wx, w]) => ({ text: t, x: wx, width: w })) })),
      fields: p.fields.map(([kind, value, on, label, multiline, x, y, width, height]) => ({ kind, value, on: on ?? undefined, label, multiline: multiline === 1, x, y, width, height })),
    } satisfies FormPage,
  })),
);
const byName = (name: string) => filledPage(pages.find((p) => p.name === name)!.page, HEADING)!;
const listOf = (filled: string) => filled.split("\n").slice(1).map((l) => l.replace(/^- /, ""));
const flat = (s: string) => s.replace(/\s*\n\s*/g, ", ");

/** A printed line with its words spread evenly over it. */
const line = (text: string, x: number, y: number, width: number, height = 0.012): FormLine => {
  const parts = text.split(" ");
  const each = width / text.length;
  let at = x;
  return { text, x, y, width, height, words: parts.map((t) => { const w = { text: t, x: at, width: t.length * each }; at += (t.length + 1) * each; return w; }) };
};
const typed = (value: string, x: number, y: number, width: number, more: Partial<FormField> = {}): FormField => ({ kind: "text", value, label: "", x, y, width, height: 0.02, ...more });
const box = (on: boolean, x: number, y: number, label = ""): FormField => ({ kind: "tick", value: "", on, label, x, y, width: 0.012, height: 0.012 });

describe("a filled form reads with everything that was typed into it", () => {
  for (const { name, page } of pages) {
    it(`${name}: every value and every box is there`, () => {
      const read = filledPage(page, HEADING)!;
      const body = read.text.slice(0, read.text.length - read.filled.length);
      const values = page.fields.filter((f) => f.kind !== "tick" && f.value);
      const ticks = page.fields.filter((f) => f.kind === "tick");
      for (const v of values) {
        expect(body).toContain(flat(v.value));
        expect(read.filled).toContain(flat(v.value));
      }
      expect(body.match(/\[[X ]\]/g)?.length ?? 0).toBe(ticks.length);
      expect(body.match(/\[X\]/g)?.length ?? 0).toBe(ticks.filter((t) => t.on).length);
      expect(read.filled.match(/\[X\]/g)?.length ?? 0).toBe(ticks.filter((t) => t.on).length);
      expect(read.filled).not.toContain("[ ]");
    });
  }
  it("puts the printed name before each value", () => {
    expect(listOf(byName("cms10106 page 2").filled)).toEqual(expect.arrayContaining(["Medicare Number: 4TK8WN2RC71", "Date of birth (mm/dd/yyyy): 03/14/1951", "State: OH", "[X] Premium payments"]));
    expect(listOf(byName("fw9 page 1").filled)).toEqual(expect.arrayContaining(["1 Name of entity/individual: Tobias Lindqvist", "6 City, state, and ZIP code: Tacoma, WA 98402", "Employer identification number: 88–1234567"]));
  });
  it("says which question a ticked Yes, No or F answers", () => {
    expect(listOf(byName("sf2809 page 17").filled)).toEqual(expect.arrayContaining(["4. Sex: [X] F", "5. Are you married? [X] Yes", "16. Sex: [X] M", "If this family member is covered by Medicare, check all that apply: [X] A"]));
    expect(listOf(byName("cms1490s page 2").filled)).toEqual(expect.arrayContaining(["Auto Accident: [X] No", "Other Accident: [X] Yes", "Are you employed and covered under an employee health plan? [X] No"]));
  });
  it("names a value in the second row of a table after the head of its column", () => {
    const list = listOf(byName("f2848 page 1").filled);
    expect(list).toEqual(expect.arrayContaining(["Description of Matter: Income", "Tax Form Number: 1040", "Description of Matter: Civil penalty", "Tax Form Number: N/A"]));
  });
  it("keeps every value whole through the lines of the paper", () => {
    const lines = paperLines([byName("cms10106 page 2").text]).map((l) => l.text);
    expect(lines).toEqual(expect.arrayContaining(["- Email address: m.okafor@example.com", "- ZIP code: 45419", "- [X] Medicare claims"]));
  });
  it("gives a writer that reads the whole paper every typed value, before the first question and with it", () => {
    const lines = paperLines([byName("cms10106 page 2").text]);
    const sources = [{ recordingId: "form", title: "Medicare form", when: "31 December 2026", lines, paper: true, talk: false }];
    const plan = askPlan("What is the email address?", sources, "en", { budget: 20_000 })!;
    expect(plan.refs).toHaveLength(lines.length);
    for (const read of [askOpening(sources, "en", 20_000)!, plan.messages]) {
      for (const value of ["Email address: m.okafor@example.com", "ZIP code: 45419", "[X] Medicare claims"]) expect(read[1]!.content).toContain(value);
    }
  });
  for (const { name, page } of pages) {
    it(`${name}: each value is shown where it stands on the page`, () => {
      const read = filledPage(page, HEADING)!;
      const lines = paperLines([read.text]).map((l) => l.text);
      const inside = (f: FormField, p: { x: number; y: number; width: number; height: number }) => p.x < f.x + f.width && p.x + p.width > f.x && p.y < f.y + f.height && p.y + p.height > f.y;
      for (const f of page.fields.filter((f) => f.kind !== "tick" && f.value)) {
        const mine = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.startsWith("- ") && l.includes(flat(f.value).slice(0, 30)));
        expect(mine.length, f.value).toBeGreaterThan(0);
        expect(mine.some(({ i }) => findOnPage(lines, i, read.pieces).some((p) => inside(f, p))), f.value).toBe(true);
      }
    });
  }
});

describe("fields a person filled in", () => {
  const read = (page: Partial<FormPage>) => filledPage({ lines: [], fields: [], ...page }, HEADING);
  it("a page without fields reads as before", () => {
    expect(read({ lines: [line("Dear tenant,", 0.1, 0.1, 0.2)] })).toBeNull();
    expect(read({ lines: [line("Name", 0.1, 0.1, 0.05)], fields: [typed("", 0.2, 0.1, 0.3)] })).toBeNull();
  });
  it("a page of a filled form where nothing is ticked shows its empty boxes and no list", () => {
    const r = read({ lines: [line("I agree", 0.13, 0.1, 0.08)], fields: [box(false, 0.11, 0.1)] })!;
    expect(r.text).toBe("[ ] I agree");
    expect(r.filled).toBe("");
  });
  it("a group of choices keeps the one that was taken", () => {
    const r = read({
      lines: [line("Preferred contact:", 0.1, 0.1, 0.15), line("Phone", 0.32, 0.1, 0.05), line("Letter", 0.42, 0.1, 0.05), line("Email", 0.52, 0.1, 0.05)],
      fields: [box(false, 0.3, 0.1), box(true, 0.4, 0.1), box(false, 0.5, 0.1)],
    })!;
    expect(r.text.split("\n")[0]).toBe("Preferred contact: [ ] Phone [X] Letter [ ] Email");
    expect(listOf(r.filled)).toEqual(["[X] Letter"]);
  });
  it("a group that has a name of its own says what was chosen for it", () => {
    const r = read({
      lines: [line("Phone", 0.32, 0.1, 0.05), line("Letter", 0.42, 0.1, 0.05)],
      fields: [box(false, 0.3, 0.1, "How may we reach you?"), box(true, 0.4, 0.1, "How may we reach you?")],
    })!;
    expect(listOf(r.filled)).toEqual(["How may we reach you? [X] Letter"]);
  });
  it("a name left of its field wins over the words of the row above", () => {
    const r = read({ lines: [line("Phone", 0.33, 0.1, 0.05), line("Marital status", 0.1, 0.136, 0.12)], fields: [typed("Married", 0.3, 0.134, 0.2)] })!;
    expect(listOf(r.filled)).toEqual(["Marital status: Married"]);
  });
  it("on a page lying on its side a short name still names its field", () => {
    const read = filledPage({ lines: [line("Name", 0.0713, 0.127, 0.0306, 0.0207), line("City", 0.0713, 0.196, 0.0225, 0.0207)], fields: [typed("Ana Ruiz", 0.1188, 0.121, 0.2375, { height: 0.0269 }), typed("Porto", 0.1188, 0.19, 0.2375, { height: 0.0269 })] }, HEADING)!;
    expect(listOf(read.filled)).toEqual(["Name: Ana Ruiz", "City: Porto"]);
  });
  it("a chosen option reads as the words on the form, not as the code the file keeps", () => {
    const options = [{ value: "01", text: "Single" }, { value: "02", text: "Married" }];
    const r = read({ lines: [line("Marital status", 0.1, 0.1, 0.12)], fields: [typed("02", 0.24, 0.1, 0.2, { kind: "choice", options })] })!;
    expect(listOf(r.filled)).toEqual(["Marital status: Married"]);
    expect(r.text).not.toContain("02");
  });
  it("one box per digit reads as one number", () => {
    const digits = [..."40718293"].map((d, i) => typed(d, 0.3 + i * 0.022, 0.1, 0.02));
    const r = read({ lines: [line("Account number", 0.1, 0.103, 0.15)], fields: digits })!;
    expect(listOf(r.filled)).toEqual(["Account number: 40718293"]);
  });
  it("a day, a month and a year in fields of their own do not run into one number, and a number in parts stays together", () => {
    const parts = (values: string[], x: number) => values.map((v, i) => typed(v, x + i * 0.034, 0.1, 0.02));
    const r = read({ lines: [line("Born", 0.1, 0.103, 0.05)], fields: [...parts(["61", "4", "17"], 0.2), typed("160", 0.2, 0.3, 0.03), typed("0099", 0.25, 0.3, 0.04)] })!;
    expect(listOf(r.filled)).toEqual(["Born: 61 4 17", "160 0099"]);
  });
  it("one letter in the field beside a date is an answer of its own", () => {
    const r = read({ lines: [line("Geburtsdatum", 0.1, 0.08, 0.09), line("Geschlecht", 0.206, 0.08, 0.07)], fields: [typed("21.05.2020", 0.1, 0.1, 0.1), typed("w", 0.206, 0.1, 0.06)] })!;
    expect(listOf(r.filled)).toEqual(["Geburtsdatum: 21.05.2020", "Geschlecht: w"]);
  });
  it("a long answer over many lines stays one answer under its question", () => {
    const value = "The boiler stopped on 3 March.\r\nThe landlord was told the same day\r\nand came on 19 March.";
    const r = read({ lines: [line("Describe what happened", 0.1, 0.1, 0.2), line("Signature", 0.1, 0.5, 0.1)], fields: [typed(value, 0.1, 0.12, 0.8, { height: 0.3, multiline: true })] })!;
    expect(listOf(r.filled)).toEqual(["Describe what happened: The boiler stopped on 3 March. The landlord was told the same day, and came on 19 March."]);
    expect(r.text.indexOf("The boiler")).toBeLessThan(r.text.indexOf("Signature"));
  });
  it("a value that is also printed in its place comes once", () => {
    const r = read({ lines: [line("Name", 0.1, 0.1, 0.05), line("Ilse Brandt", 0.21, 0.103, 0.1), line("Date", 0.1, 0.2, 0.05)], fields: [typed("Ilse Brandt", 0.2, 0.1, 0.3), typed("12 May 2031", 0.2, 0.2, 0.3)] })!;
    expect(r.text.slice(0, r.text.length - r.filled.length).match(/Ilse Brandt/g)).toHaveLength(1);
    expect(listOf(r.filled)).toEqual(["Name: Ilse Brandt", "Date: 12 May 2031"]);
  });
  it("Hebrew: the name stands right of its field", () => {
    const r = read({
      lines: [line("שם מלא", 0.8, 0.1, 0.1), line("תאריך לידה", 0.8, 0.14, 0.1)],
      fields: [typed("נועה ברק", 0.45, 0.098, 0.33), typed("14.2.1988", 0.45, 0.138, 0.33)],
    })!;
    expect(listOf(r.filled)).toEqual(["שם מלא: נועה ברק", "תאריך לידה: 14.2.1988"]);
  });
  it("Japanese, Korean and Chinese values keep their names and their questions", () => {
    const r = read({
      lines: [line("氏名", 0.1, 0.1, 0.04), line("생년월일", 0.1, 0.14, 0.07), line("聯絡地址", 0.1, 0.18, 0.07), line("配偶者の有無", 0.1, 0.22, 0.1), line("有", 0.24, 0.22, 0.015), line("無", 0.3, 0.22, 0.015)],
      fields: [typed("佐藤 美咲", 0.2, 0.098, 0.3), typed("1991년 4월 2일", 0.2, 0.138, 0.3), typed("台北市中山區南京東路12號", 0.2, 0.178, 0.5), box(true, 0.225, 0.22), box(false, 0.285, 0.22)],
    })!;
    expect(listOf(r.filled)).toEqual(["氏名: 佐藤 美咲", "생년월일: 1991년 4월 2일", "聯絡地址: 台北市中山區南京東路12號", "配偶者の有無: [X] 有"]);
  });
  it("a form whose own words are a picture: every value gets the words that were read around it, and a misread value does not count", () => {
    const seen = [
      { text: "氏名 山野さくり", x: 0.1, y: 0.103, width: 0.3, height: 0.012 },
      { text: "口 障害者 ☑ 勤労学生", x: 0.1, y: 0.2, width: 0.42, height: 0.012 },
      { text: "提出日", x: 0.1, y: 0.303, width: 0.06, height: 0.012 },
    ];
    const r = filledPicture([typed("山野 さくら", 0.18, 0.1, 0.3), box(false, 0.098, 0.2), { ...box(true, 0.275, 0.2), width: 0.03 }, typed("令和8年4月1日", 0.2, 0.3, 0.3)], seen, HEADING)!;
    expect(r.text.slice(0, r.text.length - r.filled.length)).toMatch(/^氏名 山野 さくら\s+\[ \] 障害者 \[X\] 勤労学生\s+提出日 令和8年4月1日\s*$/);
    expect(listOf(r.filled)).toEqual(["氏名: 山野 さくら", "[X] 勤労学生", "提出日: 令和8年4月1日"]);
  });
  it("narrow boxes under their words, all explained by the heading of the part: the ticked one is named by the word above it", () => {
    const part = "Part 1. Information About Attorney or Accredited Representative";
    const r = read({
      lines: [line("Street Number and Name", 0.1, 0.1, 0.17), line("Apt.", 0.5, 0.1, 0.03), line("Ste.", 0.55, 0.1, 0.03), line("Flr.", 0.6, 0.1, 0.03)],
      fields: [typed("12 Harbour Lane", 0.1, 0.117, 0.35), box(false, 0.505, 0.117, part), box(true, 0.555, 0.117, part), box(false, 0.605, 0.117, part)],
    })!;
    expect(listOf(r.filled)).toEqual(["Street Number and Name: 12 Harbour Lane", "[X] Ste."]);
    expect(r.text).not.toContain("Part 1.");
    expect(r.text).toContain("12 Harbour Lane [ ] Apt. [X] Ste. [ ] Flr.");
  });
  it("two names and their values that the photo reader took for one line", () => {
    const seen = [{ text: "Name Anna Berger Born 4 May 1990", x: 0.1, y: 0.1, width: 0.64, height: 0.012 }];
    const r = filledPicture([typed("Anna Berger", 0.19, 0.1, 0.23), typed("4 May 1990", 0.53, 0.1, 0.22)], seen, HEADING)!;
    expect(listOf(r.filled)).toEqual(["Name: Anna Berger", "Born: 4 May 1990"]);
    expect(r.text).toMatch(/^Name Anna Berger/);
  });
  it("a printed word that begins with a sign like a square keeps it", () => {
    const seen = [{ text: "口座振替", x: 0.115, y: 0.2, width: 0.08, height: 0.012 }];
    const r = filledPicture([box(true, 0.098, 0.2)], seen, HEADING)!;
    expect(listOf(r.filled)).toEqual(["[X] 口座振替"]);
  });
  it("a note typed over a page that has no fields of its own is read where it stands", () => {
    const r = read({ lines: [line("Start date:", 0.1, 0.1, 0.1), line("Rent per month:", 0.1, 0.14, 0.13)], fields: [typed("1 June 2031", 0.22, 0.1, 0.12, { height: 0.012 }), typed("€940", 0.25, 0.14, 0.05, { height: 0.012 })] })!;
    expect(r.text).toContain("Start date: 1 June 2031");
    expect(listOf(r.filled)).toEqual(["Start date: 1 June 2031", "Rent per month: €940"]);
  });
  it("does not stumble over a damaged form", () => {
    const r = read({ lines: [line("Name", 0.1, 0.1, 0.05)], fields: [typed("Ana Ruiz", 0.2, 0.1, 0.3), typed("lost", 0.2, 0.2, 0), typed("outside", 1.4, 3, 0.2)] })!;
    expect(r.text).toContain("Name Ana Ruiz");
  });
});
