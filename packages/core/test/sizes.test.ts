import { afterEach, describe, expect, it } from "vitest";
import { formatBytes, formatModelBytes, writeSizesFor } from "../src/index";

afterEach(() => writeSizesFor("en"));

describe("sizes in the app's language", () => {
  it.each([
    ["en", "1.21 GB", "473 MB", "462 kB", "12.4 MB", "0 B"],
    ["de", "1,21 GB", "473 MB", "462 kB", "12,4 MB", "0 B"],
    ["es", "1,21 GB", "473 MB", "462 kB", "12,4 MB", "0 B"],
    ["pt-BR", "1,21 GB", "473 MB", "462 kB", "12,4 MB", "0 B"],
    ["fr", "1,21 Go", "473 Mo", "462 ko", "12,4 Mo", "0 o"],
    ["ja", "1.21 GB", "473 MB", "462 kB", "12.4 MB", "0 B"],
  ])("%s", (locale, writer, listener, small, sent, none) => {
    writeSizesFor(locale);
    expect(formatModelBytes(1_212_103_520)).toBe(writer);
    expect(formatModelBytes(473_022_432)).toBe(listener);
    expect(formatModelBytes(462_000)).toBe(small);
    expect(formatBytes(13_002_342)).toBe(sent);
    expect(formatBytes(0)).toBe(none);
    expect(formatModelBytes(0)).toBe(none);
  });
});
