import { describe, expect, it } from "vitest";
import { sumsAsWritten } from "../src/rag/sums";

const LEASE = "Rent is $1,850 per month.\nOn signing, the Tenant pays a security deposit of $2,500. A late charge of $50 is due after the fifth day.";
const said = (answer: string, source = LEASE) => sumsAsWritten(answer, [source]);

describe("a sum keeps the money its source prints", () => {
  it.each([
    ["Die Kaution beträgt 2.500 Euro. [6]", "Die Kaution beträgt $2,500. [6]"],
    ["Das Kaution beträgt 2.500 €. [6]", "Das Kaution beträgt $2,500. [6]"],
    ["Le dépôt est de 2 500 euros [1].", "Le dépôt est de $2,500 [1]."],
    ["La fianza es de €2.500,00.", "La fianza es de $2,500."],
    ["敷金は2,500円です。", "敷金は$2,500です。"],
    ["보증금은 2,500유로입니다.", "보증금은 $2,500입니다."],
    ["The rent is £1,850 and the deposit €2,500.", "The rent is $1,850 and the deposit $2,500."],
  ])("%s", (answer, fixed) => expect(said(answer)).toBe(fixed));

  it.each(["Die Kaution beträgt 2.500 US-Dollar.", "Das Kaution beträgt 2.500 dollar. [6]", "La caução é de 2.500 dólares.", "敷金は2,500ドルです。", "The deposit is $2,500 [6].", "押金是2,500元。"])("leaves the right money alone: %s", (answer) => expect(said(answer)).toBe(answer));

  it("leaves a figure the source gives no money, or two kinds of it", () => {
    expect(said("Es sind 30 Euro.", "It is returned within 30 days.")).toBe("Es sind 30 Euro.");
    expect(said("Es sind 50 Euro.", "A fee of $50, or €50 abroad.")).toBe("Es sind 50 Euro.");
    expect(said("Es sind 50 Euro.", "A fee of $50 after 50 days.")).toBe("Es sind 50 Euro.");
    expect(said("Es sind 999 Euro.")).toBe("Es sind 999 Euro.");
  });

  it("says a spoken sum as it was spoken, and tells 12.50 from 1,250", () => {
    expect(said("She paid $1,050.", "She paid a deposit of 1050 pounds.")).toBe("She paid 1050 pounds.");
    expect(said("Es kostet 12,50 Euro.", "It costs $1,250.")).toBe("Es kostet 12,50 Euro.");
    expect(said("Es kostet 12,50 Euro.", "It costs $12.50.")).toBe("Es kostet $12.50.");
  });

  it("does not read a word that only begins like money", () => {
    expect(said("In 2026 wonderful things happened.", "On $2026.")).toBe("In 2026 wonderful things happened.");
    expect(said("Clause 6 Eurostar", "Clause $6")).toBe("Clause 6 Eurostar");
  });
});
