import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const themedStyles = [
    {
        theme: "terminal",
        css: readFileSync(new URL("../../terminal-theme.css", import.meta.url), "utf8"),
    },
    {
        theme: "dark-academia",
        css: readFileSync(new URL("../../dark-academia-theme.css", import.meta.url), "utf8"),
    },
];

describe("site theme images", () => {
    for (const { theme, css } of themedStyles) {
        test(`${theme} keeps the original image colors`, () => {
            expect(css).not.toMatch(/filter:\s*(?:sepia|grayscale|hue-rotate|saturate|brightness|contrast)/i);
            expect(css).toMatch(
                new RegExp(`html\\[data-site-theme="${theme}"\\] img \\{[^}]*filter: none !important;`),
            );
            expect(css).toMatch(
                new RegExp(`html\\[data-site-theme="${theme}"\\] img \\{[^}]*mix-blend-mode: normal !important;`),
            );
        });
    }
});
