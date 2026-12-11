import { createBergamotBacking, type BergamotBackingShape } from "./backing";
import {
  DEFAULT_MODEL_BASE_URL,
  PIVOT_LANGUAGE,
  normalizeModelBaseUrl,
  resolveModelChain,
} from "./catalog";
import { detectLanguage } from "./detect";
import {
  protectInline,
  splitMarkdown,
  splitSentences,
  type MarkdownSegment,
  type ProtectedInline,
} from "./markdown";

function engineUrl(): string {
  // 运行时拼绝对地址，避免 Vite 把 public 资源当源码模块处理
  const base = new URL(import.meta.env.BASE_URL, window.location.origin);
  return new URL("bergamot/translator.js", base).href;
}

type TranslateRequest = {
  from: string;
  to: string;
  text: string;
  html?: boolean;
  priority?: number;
};

type Translator = {
  translate(request: TranslateRequest): Promise<{ target: { text: string } }>;
  delete(): Promise<void>;
  remove(filter: () => boolean): void;
};

type TranslatorModule = {
  BatchTranslator: new (options?: Record<string, unknown>, backing?: unknown) => Translator;
  TranslatorBacking: new (options?: Record<string, unknown>) => BergamotBackingShape;
};

export type TranslationErrorCode = "no-source" | "unsupported-pair" | "engine";

export class TranslationError extends Error {
  code: TranslationErrorCode;

  constructor(code: TranslationErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "TranslationError";
    this.code = code;
  }
}

export type TranslationProgress =
  | { phase: "download"; pair: string; loaded: number; total: number }
  | { phase: "translate"; done: number; total: number };

export type ArticleTranslationResult = {
  title: string;
  content: string;
  source: string;
  target: string;
  models: string[];
};

let modulePromise: Promise<TranslatorModule> | null = null;
let translatorPromise: Promise<Translator> | null = null;
let translatorBaseUrl = "";

/** The backing is created once per translator, so progress goes through this sink. */
let progressSink: ((progress: TranslationProgress) => void) | null = null;

async function loadTranslatorModule(): Promise<TranslatorModule> {
  if (!modulePromise) {
    const url = engineUrl();
    modulePromise = import(/* @vite-ignore */ url)
      .then((module) => module as TranslatorModule)
      .catch((error) => {
        modulePromise = null;
        throw error;
      });
  }

  return modulePromise;
}

export async function getTranslator(baseUrl: string | undefined): Promise<Translator> {
  const normalized = normalizeModelBaseUrl(baseUrl ?? DEFAULT_MODEL_BASE_URL);

  if (translatorPromise && translatorBaseUrl === normalized) {
    return translatorPromise;
  }

  if (translatorPromise) {
    const previous = await translatorPromise.catch(() => null);
    await previous?.delete().catch(() => undefined);
  }

  translatorBaseUrl = normalized;
  translatorPromise = (async () => {
    const module = await loadTranslatorModule();
    const Backing = createBergamotBacking(module.TranslatorBacking, {
      baseUrl: normalized,
      onProgress: (progress) => {
        progressSink?.({
          phase: "download",
          pair: progress.pair,
          loaded: progress.loaded,
          total: progress.total,
        });
      },
    });

    return new module.BatchTranslator(
      {
        workers: 1,
        batchSize: 8,
        pivotLanguage: PIVOT_LANGUAGE,
        cacheSize: 0,
      },
      new Backing({}),
    );
  })().catch((error) => {
    translatorPromise = null;
    throw error;
  });

  return translatorPromise;
}

export async function disposeTranslator(): Promise<void> {
  const pending = translatorPromise;
  translatorPromise = null;
  translatorBaseUrl = "";

  if (pending) {
    const translator = await pending.catch(() => null);
    await translator?.delete().catch(() => undefined);
  }
}

let traditionalConverter: ((input: string) => string) | null = null;

async function toTraditional(text: string): Promise<string> {
  if (!text) return text;

  if (!traditionalConverter) {
    const OpenCC = await import("opencc-js/cn2t");
    traditionalConverter = OpenCC.Converter({ from: "cn", to: "twp" });
  }

  return traditionalConverter(text);
}

function isCjk(language: string): boolean {
  return language === "zh" || language === "ja";
}

const WORD_PATTERN = /[\p{L}\p{N}]/u;

type SentenceJob = {
  segmentIndex: number;
  text: string;
  inline: ProtectedInline;
};

function buildSentenceJobs(segments: MarkdownSegment[]): { jobs: SentenceJob[]; total: number } {
  const jobs: SentenceJob[] = [];

  segments.forEach((segment, index) => {
    if (segment.kind !== "text") return;

    const inline = protectInline(segment.text);

    for (const sentence of splitSentences(inline.html)) {
      if (!sentence.trim()) continue;
      jobs.push({
        segmentIndex: index,
        text: sentence,
        inline,
      });
    }
  });

  return { jobs, total: jobs.length };
}

export async function translateArticle(input: {
  title: string | null;
  content: string;
  target: string;
  source?: string | null;
  baseUrl?: string;
  signal?: AbortSignal;
  onProgress?: (progress: TranslationProgress) => void;
}): Promise<ArticleTranslationResult> {
  const title = input.title ?? "";
  const content = input.content ?? "";
  const targetIsTraditional = input.target === "zh-TW";
  const target = targetIsTraditional ? "zh" : input.target;
  const source = (input.source ?? detectLanguage(`${title}\n${content}`) ?? "").trim();

  if (!source) {
    throw new TranslationError("no-source", "无法识别原文语言");
  }

  if (source === target) {
    if (targetIsTraditional) {
      return {
        title: await toTraditional(title),
        content: await toTraditional(content),
        source,
        target: input.target,
        models: [],
      };
    }

    return { title, content, source, target: input.target, models: [] };
  }

  const chain = resolveModelChain(source, target);
  if (!chain.length) {
    throw new TranslationError("unsupported-pair", `不支持 ${source} → ${target} 的离线翻译`);
  }

  const translator = await getTranslator(input.baseUrl);
  const previousSink = progressSink;
  progressSink = input.onProgress ?? null;

  const segments = splitMarkdown(content);
  const { jobs, total } = buildSentenceJobs(segments);
  let done = 0;

  const { from, to } = { from: source, to: target };

  const translateOne = async (text: string, html = false): Promise<string> => {
    if (input.signal?.aborted) {
      throw new DOMException("Translation aborted", "AbortError");
    }

    const response = await translator.translate({ from, to, text, html });
    return response.target.text;
  };

  // Placeholders go through the engine's HTML mode: it keeps `<xN>` tags in
  // place while translating the surrounding sentence as a whole, so the
  // restored URLs, code and markers land in the right spot.
  const cjkTarget = isCjk(target);
  const PLACEHOLDER_TAGS = /<x\d+>[\s\S]*?<\/x\d+>|<x\d+\/>/g;

  const tidy = (value: string): string => {
    const restored = value.replace(/\s+/g, " ").trim();

    if (!cjkTarget) {
      return restored
        .replace(/\s+([,.;:!?]|\)|\])/g, "$1")
        .replace(/(\(|\[)\s+/g, "$1")
        .replace(/([.,;:!?])(?=\(|\[)/g, "$1 ")
        .replace(/(\]|\)|`)(?=[A-Za-z0-9])/g, "$1 ")
        .replace(/([A-Za-z0-9])(?=\(|\[|`)/g, "$1 ")
        .replace(/\s+/g, " ")
        .trim();
    }

    return restored
      .replace(/\s+([*~]+)/g, "$1")
      .replace(/([*~]+)\s+/g, "$1")
      .replace(/\s+([，。！？；：、）】])/g, "$1")
      .replace(/([（【])\s+/g, "$1")
      .replace(/([，。！？；：、])\s+/g, "$1");
  };

  const translateSentence = async (text: string, inline: ProtectedInline): Promise<string> => {
    const withoutPlaceholders = text.replace(PLACEHOLDER_TAGS, " ");

    if (!WORD_PATTERN.test(withoutPlaceholders)) {
      return tidy(inline.restore(text));
    }

    return tidy(inline.restore(await translateOne(text, true)));
  };

  const abortHandler = () => {
    translator.remove(() => true);
  };
  input.signal?.addEventListener("abort", abortHandler);

  try {
    const titleInline = title.trim() ? protectInline(title) : null;

    const titlePromise = titleInline
      ? translateSentence(titleInline.html, titleInline)
      : Promise.resolve("");

    const results = await Promise.all(
      jobs.map(async (job) => {
        const translated = await translateSentence(job.text, job.inline);
        done += 1;
        progressSink?.({ phase: "translate", done, total });
        return { job, translated };
      }),
    );

    const restoredTitle = await titlePromise;

    const bySegment = new Map<number, string[]>();
    for (const { job, translated } of results) {
      const list = bySegment.get(job.segmentIndex) ?? [];
      list.push(translated);
      bySegment.set(job.segmentIndex, list);
    }

    const translatedSegments = segments.map((segment, index) => {
      if (segment.kind !== "text") return segment.text;
      const parts = bySegment.get(index) ?? [];
      return `${segment.prefix}${parts.join(cjkTarget ? "" : " ")}`;
    });

    const rebuilt = segments
      .map((segment, index) => (segment.kind === "text" ? translatedSegments[index] : segment.text))
      .join("\n");

    const outputTitle = targetIsTraditional ? await toTraditional(restoredTitle) : restoredTitle;
    const outputContent = targetIsTraditional ? await toTraditional(rebuilt) : rebuilt;

    return {
      title: outputTitle,
      content: outputContent,
      source,
      target: input.target,
      models: chain.map((item) => `${item.from}→${item.to}`),
    };
  } catch (error) {
    if (input.signal?.aborted) {
      throw new DOMException("Translation aborted", "AbortError");
    }
    if (error instanceof TranslationError) throw error;
    throw new TranslationError("engine", error instanceof Error ? error.message : String(error), {
      cause: error,
    });
  } finally {
    input.signal?.removeEventListener("abort", abortHandler);
    progressSink = previousSink;
  }
}
