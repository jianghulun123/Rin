/**
 * Markdown-aware splitting for machine translation.
 *
 * Bergamot translates plain sentences; feeding it raw Markdown mangles URLs,
 * code and emphasis markers. Every translatable line keeps its marker
 * (`#`, `-`, `>` …) outside the text, and inline structures are swapped for
 * `<xN>N</xN>` placeholders. The engine translates those with `html: true`, so
 * the placeholders move with the sentence instead of vanishing, and their
 * contents are restored verbatim afterwards.
 */

const PLACEHOLDER = /<x(\d+)>[\s\S]*?<\/x\1>/g;
const PLACEHOLDER_SELF = /<x(\d+)\/>/g;

export type MarkdownSegment =
  | { kind: "raw"; text: string }
  | { kind: "text"; prefix: string; text: string };

export type ProtectedInline = {
  html: string;
  restore: (value: string) => string;
};

const RAW_LINE_PATTERNS: RegExp[] = [
  /^\s*```/, // fenced code
  /^\s*~~~/, // fenced code
  /^\s*\|/, // tables
  /^\s*\[[^\]]+\]:\s*\S+/, // reference links
  /^\s*<[^>]+>\s*$/, // standalone HTML tag
];

const IMAGE_LINE = /^\s*!\[[^\]]*\]\([^)]*\)\s*$/;
const HEADING = /^(#{1,6}\s+)(.*)$/;
const LIST_ITEM = /^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/;
const QUOTE = /^(\s*(?:>\s?)+)(.*)$/;

export function protectInline(text: string): ProtectedInline {
  const store: string[] = [];
  const token = (value: string) => {
    const index = store.push(value) - 1;
    return `<x${index}>${index}</x${index}>`;
  };

  let output = text;

  // Raw HTML tags are tokenized first: later steps must not treat the
  // `<xN>N</xN>` placeholders we generate as real tags.
  output = output.replace(/<\/?[A-Za-z][^>]*>/g, (match) => token(match));

  // Images are kept verbatim: translating alt text is rarely worth the risk of
  // corrupting the path.
  output = output.replace(/!\[[^\]]*\]\([^)\s]*(?:\s+"[^"]*")?\)/g, (match) => token(match));

  // Inline code stays untouched.
  output = output.replace(/`[^`\n]+`/g, (match) => token(match));

  // Keep link targets but let the label be translated.
  output = output.replace(/\]\(([^)\s]+)(\s+"[^"]*")?\)/g, (_match, url: string) => `]${token(`(${url})`)}`);

  // Bare URLs and LaTeX.
  output = output.replace(/https?:\/\/[^\s<>"')\]]+/g, (match) => token(match));
  output = output.replace(/\$\$[\s\S]*?\$\$/g, (match) => token(match));
  output = output.replace(/\$[^$\n]+\$/g, (match) => token(match));

  // Emphasis markers are punctuation soup to the tokenizer, so keep them out of
  // the MT input as well. Underscores double as identifier glue (`snake_case`).
  output = output.replace(/(\*\*|__|~~|\*|_)/g, (match) => token(match));

  // Square brackets carry link syntax; without this the engine silently drops
  // them and `[label](url)` degrades to `label(url)`.
  output = output.replace(/(\[|\])/g, (match) => token(match));

  const restore = (value: string) =>
    value
      .replace(PLACEHOLDER, (_match, index: string) => store[Number(index)] ?? "")
      .replace(PLACEHOLDER_SELF, (_match, index: string) => store[Number(index)] ?? "");

  return { html: output, restore };
}

function splitPrefix(line: string): { prefix: string; text: string } {
  const heading = HEADING.exec(line);
  if (heading) {
    return { prefix: heading[1], text: heading[2] };
  }

  const quote = QUOTE.exec(line);
  if (quote) {
    return { prefix: quote[1], text: quote[2] };
  }

  const list = LIST_ITEM.exec(line);
  if (list) {
    return { prefix: list[1], text: list[2] };
  }

  return { prefix: "", text: line };
}

/**
 * Splits Markdown into raw and translatable segments, one per line. Blank
 * lines are preserved because they carry paragraph structure.
 */
export function splitMarkdown(markdown: string): MarkdownSegment[] {
  const lines = markdown.split("\n");
  const segments: MarkdownSegment[] = [];
  let inFence = false;

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      segments.push({ kind: "raw", text: line });
      continue;
    }

    if (inFence || !line.trim()) {
      segments.push({ kind: "raw", text: line });
      continue;
    }

    if (IMAGE_LINE.test(line) || RAW_LINE_PATTERNS.some((pattern) => pattern.test(line))) {
      segments.push({ kind: "raw", text: line });
      continue;
    }

    const { prefix, text } = splitPrefix(line);
    if (!text.trim()) {
      segments.push({ kind: "raw", text: line });
      continue;
    }

    segments.push({ kind: "text", prefix, text });
  }

  return segments;
}

export function joinMarkdown(segments: MarkdownSegment[], translations: string[]): string {
  let index = 0;
  return segments
    .map((segment) => {
      if (segment.kind === "raw") {
        return segment.text;
      }

      const translated = translations[index++] ?? segment.text;
      return `${segment.prefix}${translated}`;
    })
    .join("\n");
}

export function countTranslatableSegments(segments: MarkdownSegment[]): number {
  return segments.filter((segment) => segment.kind === "text").length;
}

/**
 * Bergamot works best on sentence-sized requests. Long lines are split on
 * sentence boundaries so each request stays inside a comfortable length.
 */
export function splitSentences(text: string, maxLength = 400): string[] {
  if (text.length <= maxLength) {
    return [text];
  }

  const pieces = text.match(/[^.!?。！？；;\n]+[.!?。！？；;]?/g) ?? [text];
  const out: string[] = [];
  let current = "";

  for (const piece of pieces) {
    if (current && current.length + piece.length > maxLength) {
      out.push(current.trim());
      current = "";
    }

    if (piece.length > maxLength) {
      for (let offset = 0; offset < piece.length; ) {
        let end = Math.min(offset + maxLength, piece.length);

        // Never cut through an `<xN>…</xN>` placeholder: half a tag would be
        // sent to the engine and could not be restored.
        for (const match of piece.matchAll(/<x\d+>[\s\S]*?<\/x\d+>/g)) {
          const start = match.index ?? 0;
          const stop = start + match[0].length;
          if (start < end && end < stop) {
            end = stop;
            break;
          }
          if (start >= end) break;
        }

        out.push(piece.slice(offset, end));
        offset = end;
      }
      continue;
    }

    current += piece;
  }

  if (current.trim()) {
    out.push(current.trim());
  }

  return out.length ? out : [text];
}
