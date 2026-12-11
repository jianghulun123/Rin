import { isDarkSiteTheme, normalizeSiteTheme, type SiteTheme } from "../components/site-theme-options";

const SITE_THEME_ATTRIBUTE = "data-site-theme";
const SAVED_COLOR_MODE_ATTRIBUTE = "data-pre-theme-color-mode";

/**
 * Applies the site-wide visual theme.
 *
 * Dark-only themes (terminal and dark academia) pin the document color mode
 * to dark while active. The previous mode is restored when the user switches
 * back to the default theme or moves between the two dark themes.
 */
export function applySiteTheme(value: string | SiteTheme | undefined | null) {
    const theme = normalizeSiteTheme(value);
    const root = document.documentElement;
    const wasDarkTheme = isDarkSiteTheme(root.getAttribute(SITE_THEME_ATTRIBUTE));
    const nextIsDarkTheme = isDarkSiteTheme(theme);

    if (nextIsDarkTheme && !wasDarkTheme) {
        root.setAttribute(SAVED_COLOR_MODE_ATTRIBUTE, root.getAttribute("data-color-mode") || "system");
    }

    root.setAttribute(SITE_THEME_ATTRIBUTE, theme);

    if (nextIsDarkTheme) {
        root.setAttribute("data-color-mode", "dark");
        return;
    }

    const savedColorMode = root.getAttribute(SAVED_COLOR_MODE_ATTRIBUTE);
    root.removeAttribute(SAVED_COLOR_MODE_ATTRIBUTE);

    if (savedColorMode === "light" || savedColorMode === "dark") {
        root.setAttribute("data-color-mode", savedColorMode);
    }
}
