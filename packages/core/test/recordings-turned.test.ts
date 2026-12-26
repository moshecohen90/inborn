import { describe, expect, it } from "vitest";
import { turnedRound } from "../src/recordings/turned";

/* [language, what was said, the opposite of it, the same thing in other words] */
const SAID: [string, string[], string, string][] = [
  ["en", ["He has no chest pain at night."], "He has chest pain at night.", "No pain in the chest at night."],
  ["en", ["The tenant did not sign the new contract."], "The tenant signed the new contract.", "The new contract was not signed."],
  ["en", ["Do you have any chest pain?", "No."], "Chest pain.", "No chest pain."],
  ["en", ["Please stop the ibuprofen now."], "Take the ibuprofen now.", "Stop the ibuprofen."],
  ["en", ["The other side has accepted the offer."], "The other side has not accepted the offer.", "The offer was accepted."],
  ["de", ["Der Mieter hat die Kaution nicht bezahlt."], "Der Mieter hat die Kaution bezahlt.", "Die Kaution wurde nicht bezahlt."],
  ["de", ["Die Patientin hat keine Allergien gegen Penicillin."], "Die Patientin hat Allergien gegen Penicillin.", "Keine Allergie gegen Penicillin."],
  ["de", ["Die Gegenseite hat dem Vergleich zugestimmt."], "Die Gegenseite hat dem Vergleich nicht zugestimmt.", "Dem Vergleich wurde zugestimmt."],
  ["es", ["El paciente no tiene fiebre por la noche."], "El paciente tiene fiebre por la noche.", "Sin fiebre por la noche."],
  ["es", ["La empresa pagó el finiquito completo."], "La empresa no pagó el finiquito completo.", "El finiquito se pagó completo."],
  ["fr", ["Le locataire n'a pas signé l'état des lieux."], "Le locataire a signé l'état des lieux.", "L'état des lieux n'est pas signé."],
  ["fr", ["La patiente prend son traitement le matin."], "La patiente ne prend pas son traitement le matin.", "Traitement pris le matin."],
  ["pt-BR", ["A paciente não tem alergia a dipirona."], "A paciente tem alergia a dipirona.", "Sem alergia a dipirona."],
  ["pt-BR", ["A empresa pagou as horas extras."], "A empresa não pagou as horas extras.", "Horas extras pagas pela empresa."],
  ["ja", ["夜間の胸の痛みはありません。"], "夜間の胸の痛みがある。", "夜間の胸の痛みはない。"],
  ["ja", ["相手方は敷金を返還しました。"], "相手方は敷金を返還していません。", "相手方が敷金を返還した。"],
  ["ko", ["임차인은 계약서에 서명하지 않았습니다."], "임차인은 계약서에 서명했습니다.", "임차인이 계약서에 서명하지 않음."],
  ["ko", ["상대방이 보증금을 돌려주었습니다."], "상대방이 보증금을 돌려주지 않았습니다.", "상대방이 보증금을 돌려줌."],
  ["zh-Hant", ["病人沒有藥物過敏。"], "病人有藥物過敏。", "病人沒有對藥物過敏。"],
  ["zh-Hant", ["房東已經退還押金。"], "房東沒有退還押金。", "房東退還了押金。"],
];

describe("a written sentence against the lines it came from", () => {
  it.each(SAID)("%s: %j is turned round by %j, not by %j", (language, near, opposite, same) => {
    expect(turnedRound(opposite, near, language)).toBe(true);
    expect(turnedRound(same, near, language)).toBe(false);
  });

  it.each([
    ["en", "Don't forget to bring the letter.", "Bring the letter."],
    ["en", "Half a glass is not a problem.", "Half a glass is fine."],
    ["en", "Take no more than two tablets a day.", "Take up to two tablets a day."],
    ["en", "The rent is still outstanding.", "The rent has not been paid."],
    ["en", "If they don't move I'll ask the other supplier.", "Ask the other supplier."],
    ["de", "Vergessen Sie nicht die Überweisung.", "Überweisung mitbringen."],
    ["es", "No olvide traer los estudios.", "Traer los estudios."],
    ["fr", "N'oubliez pas de rappeler le tribunal.", "Rappeler le tribunal."],
    ["pt-BR", "Falta pagar a segunda parcela.", "A segunda parcela não foi paga."],
    ["ja", "金曜までに書類を送らなければなりません。", "金曜までに書類を送る。"],
    ["ko", "서류를 잊지 마시고 가져오세요.", "서류를 가져오기."],
    ["zh-Hant", "別忘了帶身分證。", "帶身分證。"],
  ])("%s: %j does not contradict %j", (language, said, written) => {
    expect(turnedRound(written, [said], language)).toBe(false);
  });

  it("takes a not yet for what is still to be done", () => {
    expect(turnedRound("Get the flu shot.", ["Did you get your flu shot this year?", "Not yet."], "en")).toBe(false);
  });
  it("finds a not of the sentence's own a line further on", () => {
    expect(turnedRound("The fall was not reported.", ["He slipped on the stairs."], "en")).toBe(true);
    expect(turnedRound("The fall was not reported.", ["He slipped on the stairs."], "en", ["He slipped on the stairs.", "He didn't tell anyone."])).toBe(false);
  });
  it("says nothing about a language it does not know or notes in another script", () => {
    expect(turnedRound("Pacjent ma alergię.", ["Pacjent nie ma alergii."], "pl")).toBe(false);
    expect(turnedRound("患者さんは発熱なし。", ["The patient has a fever."], "en")).toBe(false);
  });
});
