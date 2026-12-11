import { describe, expect, test } from "bun:test";
import { buildLineField, lineFieldThemeIndex } from "../linefield";

describe("buildLineField", () => {
  test("only emits the four allowed widths", () => {
    const bars = buildLineField("feed:42:quantized", 64);

    expect(bars).toHaveLength(64);
    expect(new Set(bars)).toEqual(new Set([1, 2, 3, 4]));
  });

  test("is deterministic for the same seed", () => {
    expect(buildLineField("same-seed")).toEqual(buildLineField("same-seed"));
  });

  test("changes with the seed", () => {
    expect(buildLineField("first-seed")).not.toEqual(buildLineField("second-seed"));
  });
});

describe("lineFieldThemeIndex", () => {
  test("stays inside the three surface colors", () => {
    for (const seed of ["a", "b", "c", "feed-1", "feed-2"]) {
      expect([0, 1, 2]).toContain(lineFieldThemeIndex(seed));
    }
  });
});
