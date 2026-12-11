import { describe, expect, test } from "bun:test";
import { SITE_THEMES, normalizeSiteTheme } from "../site-theme-options";

describe("normalizeSiteTheme", () => {
    test("accepts every supported site theme", () => {
        for (const theme of SITE_THEMES) {
            expect(normalizeSiteTheme(theme)).toBe(theme);
        }
    });

    test("falls back to the default theme for unknown values", () => {
        expect(normalizeSiteTheme(undefined)).toBe("default");
        expect(normalizeSiteTheme("")).toBe("default");
        expect(normalizeSiteTheme("neon")).toBe("default");
    });
});
