import { describe, expect, it } from "vitest";
import { androidChipName, marketingRamGB } from "../src/index";

describe("device naming", () => {
  it("rounds RAM to the marketed size", () => {
    expect(marketingRamGB(7.4 * 2 ** 30)).toBe(8);
    expect(marketingRamGB(3.7 * 2 ** 30)).toBe(4);
    expect(marketingRamGB(11.6 * 2 ** 30)).toBe(12);
  });
  it("names Android chips from the SoC id, then the model code, else nothing", () => {
    expect(androidChipName("SM8550", "SM-S911B")).toBe("Snapdragon 8 Gen 2");
    expect(androidChipName("sm8650-ab", null)).toBe("Snapdragon 8 Gen 3");
    expect(androidChipName("Zuma", "Pixel 8")).toBe("Tensor G3");
    expect(androidChipName(null, "ONEPLUS A6013")).toBe("Snapdragon 845");
    expect(androidChipName("unknown", "Pixel 6")).toBe("Tensor");
    expect(androidChipName("ranchu", "sdk_gphone64_arm64")).toBeNull();
    expect(androidChipName("Tensor G2", "Pixel 7")).toBe("Tensor G2");
    expect(androidChipName("Tensor G3", "Pixel 8")).toBe("Tensor G3");
    expect(androidChipName("s5e9945", "SM-S921B")).toBe("Exynos 2400");
    expect(androidChipName("MT6895Z_A/TCZA", null)).toBe("Dimensity 8100");
    expect(androidChipName(null, null)).toBeNull();
  });
});
