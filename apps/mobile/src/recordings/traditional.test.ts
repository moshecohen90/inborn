import { describe, expect, it } from "vitest";
import { toTraditional } from "./traditional";

describe("Chinese in the characters the reader uses", () => {
  it.each([
    ["当事人说明了情况", "當事人說明了情況"],
    ["他被发现头发很湿", "他被發現頭髮很濕"],
    ["湿疹已经三周，证明了过敏", "濕疹已經三週，證明了過敏"],
    ["房东说钥匙在屋里", "房東說鑰匙在屋裡"],
    ["押金是18,000元，还没退。", "押金是18,000元，還沒退。"],
    ["皇后大道以后再说", "皇后大道以後再說"],
    ["押金是用转账付的，账单在这里。", "押金是用轉帳付的，帳單在這裡。"],
  ])("%s", (heard, shown) => {
    expect(toTraditional(heard)).toBe(shown);
  });
  it("leaves text alone that is Traditional already, and what is not Chinese", () => {
    for (const text of ["房東說鑰匙在屋裡，只有一把。", "Losartan 50 mg", ""]) expect(toTraditional(text)).toBe(text);
  });
});
