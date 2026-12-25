import { describe, expect, it } from "vitest";
import type { Recording } from "@inborn/core";
import { folderNamed, foldersOf } from "./folders";

const row = (folder: string | null) => ({ folder }) as Recording;

describe("folders", () => {
  it("lists each folder once, the one used last first", () => {
    expect(foldersOf([row("Smith"), row(null), row("Levy"), row("Smith")])).toEqual(["Smith", "Levy"]);
  });

  it("finds the folder that is there before it makes a second one", () => {
    expect(folderNamed(" smith ", ["Levy", "Smith"])).toBe("Smith");
    expect(folderNamed(" Smith v. Levy ", ["Smith"])).toBe("Smith v. Levy");
  });
});
