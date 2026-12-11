export const SITE_THEMES = ["default", "terminal"] as const;

export type SiteTheme = (typeof SITE_THEMES)[number];

export function normalizeSiteTheme(value: string | undefined | null): SiteTheme {
    return SITE_THEMES.includes(value as SiteTheme) ? (value as SiteTheme) : "default";
}
