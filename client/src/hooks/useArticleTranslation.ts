import { useCallback, useEffect, useRef, useState } from "react";
import type { Feed } from "@rin/api";
import { readArticleCache, writeArticleCache } from "../translation/cache";
import { detectLanguage } from "../translation/detect";
import {
  TranslationError,
  translateArticle,
  type TranslationProgress,
} from "../translation/engine";

export type ArticleTranslationStatus =
  | "idle"
  | "available"
  | "loading"
  | "translating"
  | "completed"
  | "failed";

export type ArticleTranslationState = {
  status: ArticleTranslationStatus;
  title: string;
  content: string;
  source: string;
  progress?: TranslationProgress;
  error?: string;
  errorCode?: string;
  fromCache?: boolean;
};

const EMPTY_STATE: ArticleTranslationState = {
  status: "idle",
  title: "",
  content: "",
  source: "",
};

/**
 * Runs the in-browser Bergamot translation for an article and caches the
 * result in IndexedDB. Nothing leaves the visitor's device.
 */
export function useArticleTranslation(options: {
  feed: Feed | undefined;
  enabled: boolean;
  target: string | null;
  auto: boolean;
  baseUrl?: string;
}) {
  const { feed, enabled, target, auto, baseUrl } = options;
  const [state, setState] = useState<ArticleTranslationState>(EMPTY_STATE);
  const [runToken, setRunToken] = useState(0);
  const [forced, setForced] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const retry = useCallback(() => {
    setForced(true);
    setRunToken((value) => value + 1);
  }, []);

  // A manual "translate" click only applies to the article it was made on.
  useEffect(() => {
    setForced(false);
  }, [feed?.id, target]);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;

    if (!feed || !enabled || !target) {
      setState(EMPTY_STATE);
      return;
    }

    const source = detectLanguage(`${feed.title ?? ""}\n${feed.content}`) ?? "";
    if (source === target) {
      setState({ ...EMPTY_STATE, status: "idle", source });
      return;
    }

    const cacheKey = `${feed.id}:${feed.updatedAt}:${target}`;
    let cancelled = false;
    const controller = new AbortController();
    abortRef.current = controller;

    setState({ ...EMPTY_STATE, status: "loading", source });

    const run = async () => {
      const cached = await readArticleCache(cacheKey);
      if (cancelled) return;

      if (cached) {
        setState({
          status: "completed",
          title: cached.title,
          content: cached.content,
          source: cached.source || source,
          fromCache: true,
        });
        return;
      }

      if (!auto && !forced) {
        setState({ ...EMPTY_STATE, status: "available", source });
        return;
      }

      try {
        const result = await translateArticle({
          title: feed.title,
          content: feed.content,
          target,
          source,
          baseUrl,
          signal: controller.signal,
          onProgress: (progress) => {
            if (cancelled) return;
            setState((current) => ({
              ...current,
              status: progress.phase === "download" ? "loading" : "translating",
              progress,
            }));
          },
        });

        if (cancelled) return;

        setState({
          status: "completed",
          title: result.title,
          content: result.content,
          source: result.source,
        });

        void writeArticleCache(cacheKey, {
          title: result.title,
          content: result.content,
          source: result.source,
          cachedAt: Date.now(),
        });
      } catch (error) {
        if (cancelled || controller.signal.aborted) return;

        if (error instanceof TranslationError) {
          setState((current) => ({
            ...current,
            status: "failed",
            error: error.message,
            errorCode: error.code,
          }));
          return;
        }

        setState((current) => ({
          ...current,
          status: "failed",
          error: error instanceof Error ? error.message : String(error),
        }));
      }
    };

    void run();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [feed, enabled, target, auto, baseUrl, runToken, forced]);

  return { state, retry };
}
