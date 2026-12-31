import { expect, it } from "vitest";
import { strongParts } from "./strongParts";

it("marks the words between the stars and keeps every other character", () => {
  expect(strongParts("Tap **Permissions**, then **All permissions**.")).toEqual([
    { text: "Tap ", strong: false },
    { text: "Permissions", strong: true },
    { text: ", then ", strong: false },
    { text: "All permissions", strong: true },
    { text: ".", strong: false },
  ]);
  expect(strongParts("**A** b")).toEqual([
    { text: "A", strong: true },
    { text: " b", strong: false },
  ]);
});
