import { describe, expect, test } from "bun:test";
import { DARK_SITE_THEMES, SITE_THEMES, isDarkSiteTheme, normalizeSiteTheme } from "../site-theme-options";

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

describe("isDarkSiteTheme", () => {
    test("recognizes every dark-only theme", () => {
        for (const theme of DARK_SITE_THEMES) {
            expect(isDarkSiteTheme(theme)).toBe(true);
        }
        expect(isDarkSiteTheme("dark-academia")).toBe(true);
    });

    test("rejects the default and unknown values", () => {
        expect(isDarkSiteTheme("default")).toBe(false);
        expect(isDarkSiteTheme(undefined)).toBe(false);
        expect(isDarkSiteTheme("neon")).toBe(false);
    });

    test("treats dark academia as a supported site theme", () => {
        expect(SITE_THEMES).toContain("dark-academia");
        expect(normalizeSiteTheme("dark-academia")).toBe("dark-academia");
    });
});
