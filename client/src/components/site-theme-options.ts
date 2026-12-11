export const SITE_THEMES = ["default", "terminal", "dark-academia"] as const;

export type SiteTheme = (typeof SITE_THEMES)[number];

export const DARK_SITE_THEMES = ["terminal", "dark-academia"] as const;

export type DarkSiteTheme = (typeof DARK_SITE_THEMES)[number];

export function normalizeSiteTheme(value: string | undefined | null): SiteTheme {
    return SITE_THEMES.includes(value as SiteTheme) ? (value as SiteTheme) : "default";
}

export function isDarkSiteTheme(value: string | undefined | null): value is DarkSiteTheme {
    return DARK_SITE_THEMES.includes(value as DarkSiteTheme);
}
