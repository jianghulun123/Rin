import { useContext, useEffect, useState } from "react";
import { ClientConfigContext } from "../state/config";
import { normalizeSiteTheme, type SiteTheme } from "./site-theme-options";

function readSiteTheme(): SiteTheme {
    if (typeof document === "undefined") {
        return "default";
    }

    return normalizeSiteTheme(document.documentElement.getAttribute("data-site-theme"));
}

function formatClock(date: Date) {
    return date.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    });
}

/**
 * A tmux-style status bar pinned to the bottom of the viewport while the
 * terminal site theme is active. It watches the root theme attribute so it
 * appears immediately from the settings preview, even before the draft is
 * saved. The CPU figures are placeholders rather than real telemetry.
 */
export function TerminalStatusBar() {
    const config = useContext(ClientConfigContext);
    const [theme, setTheme] = useState<SiteTheme>(readSiteTheme);
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const root = document.documentElement;
        const updateTheme = () => setTheme(readSiteTheme());
        const observer = new MutationObserver(updateTheme);
        observer.observe(root, { attributes: true, attributeFilter: ["data-site-theme"] });
        updateTheme();

        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (theme !== "terminal") {
            return;
        }

        const timer = window.setInterval(() => {
            setNow(new Date());
        }, 1000);

        return () => window.clearInterval(timer);
    }, [theme]);

    if (theme !== "terminal") {
        return null;
    }

    const siteName = (config.get<string>("site.name") || "rin")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "rin";

    return (
        <div className="terminal-status-bar" role="status" aria-live="off" aria-label="Terminal status bar">
            <span className="terminal-status-session">
                <span className="terminal-status-cursor" aria-hidden="true" />
                <span>{siteName}@main:~/blog</span>
            </span>
            <span className="terminal-status-meta" aria-hidden="true">
                <span>{formatClock(now)}</span>
                <span>CPU --%</span>
                <span>MEM --%</span>
            </span>
        </div>
    );
}
