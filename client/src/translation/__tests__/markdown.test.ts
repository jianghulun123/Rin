import { describe, expect, test } from "bun:test";
import { detectLanguage } from "../detect";
import { protectInline, splitMarkdown, splitSentences } from "../markdown";

describe("protectInline", () => {
  test("keeps links, code, math and bare URLs after restore", () => {
    const source =
      "A [link](https://example.com/a?x=1) and `code` with $x^2$ and https://example.org/bare.";
    const inline = protectInline(source);

    expect(inline.html).not.toContain("https://example.com");
    expect(inline.restore(inline.html)).toBe(source);
  });

  test("does not treat generated placeholders as raw HTML", () => {
    const inline = protectInline("Run `npm test` before **shipping**.");

    expect(inline.html).not.toMatch(/<x\d+><x\d+>/);
    expect(inline.restore(inline.html)).toBe("Run `npm test` before **shipping**.");
  });
});

describe("splitMarkdown", () => {
  test("keeps headings, fences and blank lines intact", () => {
    const markdown = ["# Title", "", "```ts", "const a = 1;", "```", "", "- item"].join("\n");
    const segments = splitMarkdown(markdown);

    expect(segments.filter((segment) => segment.kind === "text")).toHaveLength(2);
    expect(segments.find((segment) => segment.kind === "text" && segment.text === "Title")).toBeDefined();
    expect(segments.find((segment) => segment.kind === "text" && segment.text === "item")).toBeDefined();
  });
});

describe("splitSentences", () => {
  test("never cuts a placeholder in half", () => {
    const tag = `<x0>${"a".repeat(200)}</x0>`;
    const text = `${"word ".repeat(80)}${tag}${" tail".repeat(80)}`;
    const pieces = splitSentences(text, 120);

    for (const piece of pieces) {
      const opens = (piece.match(/<x\d+>/g) ?? []).length;
      const closes = (piece.match(/<\/x\d+>/g) ?? []).length;
      expect(opens).toBe(closes);
    }
  });
});

describe("detectLanguage", () => {
  test("separates the supported source languages", () => {
    expect(detectLanguage("这是一段足够长的中文内容，用来确认语言识别会返回简体中文。")).toBe("zh");
    expect(detectLanguage("これは日本語の文章です。ひらがなとカタカナが含まれています。")).toBe("ja");
    expect(detectLanguage("This is an English paragraph with enough words to be detected.")).toBe("en");
    expect(detectLanguage("Это достаточно длинный русский текст для определения языка.")).toBe("ru");
  });
});
