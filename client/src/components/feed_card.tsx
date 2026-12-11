import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { timeago } from "../utils/timeago";
import { HashTag } from "./hashtag";
import { useEffect, useRef } from "react";
import { drawBlurhashToCanvas } from "../utils/blurhash";
import { parseImageUrlMetadata } from "../utils/image-upload";
import { useImageLoadState } from "../utils/use-image-load-state";
import { type FeedCardVariant, normalizeFeedCardVariant } from "./feed-card-options";
import type { FeedLayout } from "./feed-layout-options";
import { useSiteConfig } from "../hooks/useSiteConfig";
import { buildLineField, lineFieldThemeIndex } from "../utils/linefield";

function FeedCardImage({ src, variant }: { src: string; variant: FeedCardVariant }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const { src: cleanSrc, blurhash, width, height } = parseImageUrlMetadata(src);
    const { failed, imageRef, loaded, onError, onLoad } = useImageLoadState(cleanSrc);
    const aspectRatio = width && height ? `${width} / ${height}` : "16 / 9";
    const imageFrameClass =
        variant === "editorial"
            ? "relative flex max-h-80 w-full flex-row items-center overflow-hidden rounded-[20px]"
            : "relative mb-2 flex max-h-48 w-full flex-row items-center overflow-hidden rounded-xl";

    useEffect(() => {
        if (!blurhash || !canvasRef.current) {
            return;
        }
        try {
            drawBlurhashToCanvas(canvasRef.current, blurhash);
        } catch (error) {
            console.error("Failed to render blurhash", error);
        }
    }, [blurhash]);

    return (
        <div
            className={imageFrameClass}
            style={{ aspectRatio: aspectRatio || '16 / 9' }}
        >
            {blurhash && !loaded ? (
                <canvas
                    ref={canvasRef}
                    aria-hidden="true"
                    className="absolute inset-0 h-full w-full scale-110 object-cover blur-sm"
                />
            ) : null}
            {failed && !blurhash ? (
                <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 text-neutral-400 dark:bg-neutral-800 dark:text-neutral-500">
                    <i className="ri-image-line text-2xl" aria-hidden="true" />
                </div>
            ) : null}
            <img
                ref={imageRef}
                src={cleanSrc}
                alt=""
                width={width}
                height={height}
                onLoad={onLoad}
                onError={onError}
                className={`absolute inset-0 h-full w-full object-cover object-center transition duration-300 hover:scale-105 ${failed || (blurhash && !loaded) ? "opacity-0" : "opacity-100"
                    }`}
            />
        </div>
    );
}

const FEED_CARD_STYLES: Record<
    FeedCardVariant,
    {
        card: string;
        imageWrap: string;
        meta: string;
        summary: string;
        title: string;
    }
> = {
    default: {
        card: "flex w-full flex-col rounded-2xl bg-w p-4 duration-300 bg-button",
        imageWrap: "",
        meta: "text-gray-400 text-xs",
        summary: "line-clamp-3 text-sm text-pretty overflow-hidden dark:text-neutral-500",
        title: "break-words text-base font-bold text-gray-700 dark:text-white text-pretty overflow-hidden [overflow-wrap:anywhere]",
    },
    editorial: {
        card: "flex w-full flex-col overflow-hidden rounded-[22px] border border-black/10 bg-w p-2.5 shadow-[0_24px_60px_rgba(15,23,42,0.08)] transition-all hover:-translate-y-0.5 hover:shadow-[0_28px_70px_rgba(15,23,42,0.12)] dark:border-white/10",
        imageWrap: "mb-3 overflow-hidden rounded-[18px] border border-black/5 dark:border-white/10",
        meta: "text-[11px] font-medium uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-400",
        summary: "line-clamp-4 text-pretty text-[13px] leading-6 text-neutral-600 dark:text-neutral-300",
        title: "break-words text-lg font-semibold tracking-[-0.02em] text-neutral-900 dark:text-white text-pretty overflow-hidden [overflow-wrap:anywhere]",
    },
    linefield: {
        card: "",
        imageWrap: "",
        meta: "",
        summary: "",
        title: "",
    },
};

export type FeedCardProps = {
    id: string;
    avatar?: string;
    draft?: number;
    listed?: number;
    top?: number;
    title: string;
    summary: string;
    hashtags?: { id: number, name: string }[];
    createdAt: Date;
    updatedAt: Date;
    preview?: boolean;
    variant?: FeedCardVariant;
    layout?: FeedLayout;
    index?: number;
};

const LINE_FIELD_THEMES = [
    { background: "#eeeeeb", foreground: "#202220", muted: "#686b64", border: "#d9dbd5" },
    { background: "#2152e7", foreground: "#fafaf8", muted: "rgba(250,250,248,0.76)", border: "rgba(250,250,248,0.42)" },
    { background: "#111212", foreground: "#fafaf8", muted: "rgba(250,250,248,0.66)", border: "rgba(250,250,248,0.32)" },
] as const;

const TERMINAL_LINE_FIELD_THEME = {
    background: "#0f141a",
    foreground: "#4af626",
    muted: "#6272a4",
    border: "#1f2937",
} as const;

const DARK_ACADEMIA_LINE_FIELD_THEME = {
    background: "#f5f0e1",
    foreground: "#3d2b1f",
    muted: "#5c4033",
    border: "rgba(139,115,85,0.38)",
} as const;

export function QuantizedLineFieldCard({
    id,
    title,
    summary,
    hashtags,
    draft,
    listed,
    top,
    createdAt,
    updatedAt,
    preview = false,
    index,
    layout,
}: FeedCardProps) {
    const { t } = useTranslation();
    const siteConfig = useSiteConfig();
    const activeSiteTheme = typeof document !== "undefined"
        ? document.documentElement.getAttribute("data-site-theme")
        : null;
    const terminalTheme = siteConfig.siteTheme === "terminal" || activeSiteTheme === "terminal";
    const academiaTheme = !terminalTheme
        && (siteConfig.siteTheme === "dark-academia" || activeSiteTheme === "dark-academia");
    const safeHashtags = Array.isArray(hashtags) ? hashtags : [];
    const paletteIndex = (preview ? 0 : (index ?? lineFieldThemeIndex(`${id}:${title}`)) % 3) as 0 | 1 | 2;
    const theme = terminalTheme
        ? TERMINAL_LINE_FIELD_THEME
        : academiaTheme
            ? DARK_ACADEMIA_LINE_FIELD_THEME
            : LINE_FIELD_THEMES[paletteIndex];
    const bars = buildLineField(`${id}:${title}`);
    const badges = [
        draft === 1 ? t("draft") : null,
        listed === 0 ? t("unlisted") : null,
        top === 1 ? t("article.top.title") : null,
    ].filter(Boolean);

    const field = (
        <div
            className="pointer-events-none absolute inset-0 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-2 motion-reduce:!transform-none motion-reduce:transition-none"
            aria-hidden="true"
        >
            <div className="linefield-drift absolute inset-0">
                <div className="flex h-full w-full items-stretch justify-between gap-0.5 px-7 sm:gap-1">
                    {bars.map((width, barIndex) => (
                        <span
                            key={barIndex}
                            className="block shrink-0"
                            style={{
                                width: `${width}px`,
                                backgroundColor: theme.foreground,
                                opacity: 0.27,
                            }}
                        />
                    ))}
                </div>
                <span
                    className="absolute inset-y-0 left-[64%] w-[2px]"
                    style={{ backgroundColor: terminalTheme ? "#8be9fd" : academiaTheme ? "#8b7355" : "#267dff", opacity: 0.72 }}
                />
            </div>
        </div>
    );

    const body = (
        <>
            <div
                className="relative flex items-start justify-between gap-4 font-mono text-[11px] uppercase tracking-[0.08em]"
                style={{ color: theme.muted, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
            >
                <span className="truncate">LINE FIELD / {String((index ?? 0) + 1).padStart(2, "0")}</span>
                <span className="shrink-0">
                    {createdAt === updatedAt ? timeago(createdAt) : t("feed_card.published$time", { time: timeago(createdAt) })}
                </span>
            </div>

            <div className="relative mt-auto pt-16">
                {badges.length > 0 ? (
                    <div className="mb-3 flex flex-wrap gap-2 font-mono text-[11px] uppercase tracking-[0.08em]" style={{ color: theme.muted }}>
                        {badges.map((badge) => <span key={badge}>{badge}</span>)}
                    </div>
                ) : null}
                <h2
                    className="line-clamp-4 break-words text-[clamp(28px,4vw,36px)] leading-[1.02] tracking-[-0.02em] [overflow-wrap:anywhere]"
                    style={{
                        fontFamily: terminalTheme
                            ? "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, monospace"
                            : academiaTheme
                                ? "'EB Garamond', Garamond, Georgia, 'Songti SC', serif"
                                : "Georgia, 'Songti SC', 'Times New Roman', serif",
                    }}
                >
                    {title}
                </h2>
                <p className="mt-4 line-clamp-3 max-w-[46ch] text-[14px] leading-6" style={{ color: theme.muted }}>
                    {summary}
                </p>
                <span
                    className="mt-7 inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-[14px] transition-colors duration-150 group-hover:!border-[#267dff]"
                    style={{ borderColor: theme.border, color: theme.foreground }}
                >
                    {t("feed_card.read")}
                    <span aria-hidden="true">↗</span>
                </span>
            </div>
        </>
    );

    return (
        <div
            className={`linefield-card group relative flex w-full flex-col overflow-hidden transition-shadow duration-300 hover:shadow-[0_12px_32px_rgba(32,34,32,0.08)] motion-reduce:transition-none ${
                terminalTheme
                    ? "rounded-[2px] p-4"
                    : academiaTheme
                        ? "rounded-[2px] p-6 md:p-10"
                        : "rounded-[17px] p-7"
            } ${
                layout === "masonry" ? "aspect-[0.7] min-h-[460px]" : "min-h-[460px]"
            }`}
            style={{ backgroundColor: theme.background, color: theme.foreground }}
        >
            {field}
            {preview ? (
                <div className="relative flex flex-1 flex-col">{body}</div>
            ) : (
                <Link
                    href={`/feed/${id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative flex flex-1 flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#267dff] focus-visible:ring-offset-4"
                >
                    {body}
                </Link>
            )}
            {safeHashtags.length > 0 ? (
                <div
                    className="relative mt-6 flex flex-wrap gap-x-4 gap-y-2 border-t pt-4"
                    style={{ borderColor: theme.border }}
                >
                    {safeHashtags.map(({ name }, tagIndex) => (
                        <HashTag key={tagIndex} name={name} plain={preview} className="!text-current" />
                    ))}
                </div>
            ) : null}
        </div>
    );
}


export function FeedCard({ id, title, avatar, draft, listed, top, summary, hashtags, createdAt, updatedAt, preview = false, variant, index, layout }: FeedCardProps) {
    const { t } = useTranslation();
    const siteConfig = useSiteConfig();
    const safeHashtags = Array.isArray(hashtags) ? hashtags : [];
    const activeVariant = normalizeFeedCardVariant(variant ?? siteConfig.feedCardVariant);

    if (activeVariant === "linefield") {
        return (
            <QuantizedLineFieldCard
                id={id}
                title={title}
                summary={summary}
                hashtags={safeHashtags}
                draft={draft}
                listed={listed}
                top={top}
                createdAt={createdAt}
                updatedAt={updatedAt}
                preview={preview}
                index={index}
                layout={layout}
            />
        );
    }

    const styles = FEED_CARD_STYLES[activeVariant];
    const heading = (
        <h2 className={styles.title}>{title}</h2>
    );
    const detail = (
        <>
            <p className={`space-x-2 ${styles.meta}`}>
                <span title={new Date(createdAt).toLocaleString()}>
                    {createdAt === updatedAt ? timeago(createdAt) : t('feed_card.published$time', { time: timeago(createdAt) })}
                </span>
                {createdAt !== updatedAt &&
                    <span title={new Date(updatedAt).toLocaleString()}>
                        {t('feed_card.updated$time', { time: timeago(updatedAt) })}
                    </span>
                }
            </p>
            <p className={`space-x-2 ${styles.meta} ${activeVariant === "editorial" ? "mt-2" : ""}`}>
                {draft === 1 && <span>{t("draft")}</span>}
                {listed === 0 && <span>{t("unlisted")}</span>}
                {top === 1 && <span className="text-theme">{t('article.top.title')}</span>}
            </p>
            <p className={`whitespace-pre-line break-words [overflow-wrap:anywhere] ${styles.summary} ${activeVariant === "editorial" ? "mt-4 max-w-3xl" : ""}`}>{summary}</p>
        </>
    );
    const cover = avatar ? (
        <div className={styles.imageWrap}>
            <FeedCardImage src={avatar} variant={activeVariant} />
        </div>
    ) : null;
    const text = (
        <div className={activeVariant === "editorial" ? "px-2 pb-2" : ""}>
            {heading}
            {detail}
        </div>
    );
    const tags = safeHashtags.length > 0 && (
        <div className={`mt-auto flex flex-row flex-wrap justify-start gap-2 ${activeVariant === "editorial" ? "px-2 pt-4 pb-2" : "pt-2 gap-x-2"}`}>
            {safeHashtags.map(({ name }, index) => (
                <HashTag key={index} name={name} plain={preview} />
            ))}
        </div>
    );

    return (
        <div className={styles.card}>
            {preview ? (
                <>
                    {cover}
                    {text}
                    {tags}
                </>
            ) : (
                <>
                    <Link href={`/feed/${id}`} target="_blank" rel="noopener noreferrer" className="block min-w-0 w-full flex-1">
                        {cover}
                        {text}
                    </Link>
                    {tags}
                </>
            )}
        </div>
    );
}
