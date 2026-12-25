import { describe, expect, it } from "vitest";
import en from "../../../../packages/i18n/locales/en.json";
import { planDocsTurn, type DocsTurnInput } from "./docsGate";

const strings = en as Record<string, string>;
const plan = (over: Partial<DocsTurnInput>) => planDocsTurn({ hasAttachment: true, hasIndex: false, ...over });

describe("planDocsTurn · an attached file is never silently dropped", () => {
  it("nothing attached is plain chat, even while another chat's file is being read", () => {
    expect(plan({ hasAttachment: false })).toEqual({ kind: "model" });
    expect(plan({ hasAttachment: false, indexing: true })).toEqual({ kind: "model" });
  });

  it("a file with passages is searched", () => {
    expect(plan({ hasIndex: true })).toEqual({ kind: "retrieve" });
  });

  it("a file still being read makes the turn wait, also when another one is ready", () => {
    expect(plan({ indexing: true })).toEqual({ kind: "wait" });
    expect(plan({ indexing: true, hasIndex: true })).toEqual({ kind: "wait" });
  });

  it("a file read to the end with nothing in it is said, never answered from the model's memory", () => {
    expect(plan({ blocked: "no-text" })).toEqual({ kind: "refuse", messageKey: "documents.noText" });
    expect(plan({})).toEqual({ kind: "refuse", messageKey: "documents.notRead" });
  });

  it("thanks and a follow-up go to the model whatever the file's state", () => {
    for (const state of [{ hasIndex: true }, { indexing: true }, { blocked: "no-text" as const }]) expect(plan({ ...state, smallTalk: true })).toEqual({ kind: "model" });
  });

  it("every line the gate can show exists", () => {
    for (const key of ["documents.notFound", "documents.notRead", "documents.searchFailed", "documents.noText", "documents.reading"]) expect(strings[key], key).toBeTruthy();
  });
});
