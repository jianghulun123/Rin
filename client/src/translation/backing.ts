import {
  BERGAMOT_MODEL_PACKAGES,
  PIVOT_LANGUAGE,
  TRANSLATION_CACHE_VERSION,
  findModelPackage,
  normalizeModelBaseUrl,
} from "./catalog";

type BackingOptions = {
  baseUrl: string;
  onProgress?: (progress: { pair: string; loaded: number; total: number }) => void;
  onLog?: (message: string) => void;
};

type ModelPart = { path: string; size: number; sha256: string };
type ModelFile = { size: number; sha256: string; parts: ModelPart[] };
type ModelManifest = {
  from: string;
  to: string;
  gemmPrecision?: string;
  files: Record<string, ModelFile | undefined>;
};

type LoadOptions = { signal?: AbortSignal };

export type BergamotBackingShape = {
  options?: Record<string, unknown>;
  loadModelRegistery(): Promise<unknown>;
  loadTranslationModel(pair: { from: string; to: string }, options?: LoadOptions): Promise<unknown>;
};

const MODEL_CACHE = `rin-bergamot-models-${TRANSLATION_CACHE_VERSION}`;

function assertNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException("Translation aborted", "AbortError");
  }
}

function bytesToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256(buffer: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    return "";
  }

  return bytesToHex(await crypto.subtle.digest("SHA-256", buffer));
}

async function readCached(url: string): Promise<ArrayBuffer | null> {
  if (typeof caches === "undefined") {
    return null;
  }

  const cache = await caches.open(MODEL_CACHE);
  const hit = await cache.match(url);
  return hit ? hit.arrayBuffer() : null;
}

async function writeCached(url: string, buffer: ArrayBuffer): Promise<void> {
  if (typeof caches === "undefined") {
    return;
  }

  const cache = await caches.open(MODEL_CACHE);
  await cache.put(
    url,
    new Response(buffer, {
      headers: {
        "content-length": String(buffer.byteLength),
        "content-type": "application/octet-stream",
      },
    }),
  );
}

export async function downloadModelFile(
  url: string,
  options: {
    signal?: AbortSignal;
    onProgress?: (loaded: number, total: number) => void;
  } = {},
): Promise<ArrayBuffer> {
  const cached = await readCached(url);
  if (cached) {
    options.onProgress?.(cached.byteLength, cached.byteLength);
    return cached;
  }

  assertNotAborted(options.signal);

  const response = await fetch(url, {
    mode: "cors",
    credentials: "omit",
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(`下载模型文件失败（HTTP ${response.status}）：${url}`);
  }

  const total = Number(response.headers.get("content-length") ?? 0);
  const reader = response.body?.getReader();

  if (!reader) {
    const buffer = await response.arrayBuffer();
    options.onProgress?.(buffer.byteLength, buffer.byteLength);
    await writeCached(url, buffer);
    return buffer;
  }

  const chunks: Uint8Array[] = [];
  let loaded = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      options.onProgress?.(loaded, total || loaded);
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const buffer = merged.buffer;
  await writeCached(url, buffer);
  return buffer;
}

async function loadManifest(root: string, signal?: AbortSignal): Promise<ModelManifest> {
  const response = await fetch(`${root}manifest.json`, {
    mode: "cors",
    credentials: "omit",
    signal,
  });

  if (!response.ok) {
    throw new Error(`无法读取模型清单（HTTP ${response.status}）：${root}manifest.json`);
  }

  return (await response.json()) as ModelManifest;
}

async function loadFile(
  root: string,
  file: ModelFile,
  signal: AbortSignal | undefined,
  onDelta: (bytes: number) => void,
): Promise<ArrayBuffer> {
  const parts: Uint8Array[] = [];

  for (const part of file.parts) {
    let reportedForPart = 0;

    const buffer = await downloadModelFile(`${root}${part.path}`, {
      signal,
      onProgress: (partLoaded, partTotal) => {
        const scaled = partTotal > 0 ? Math.round((partLoaded / partTotal) * part.size) : 0;
        const delta = Math.min(part.size, scaled) - reportedForPart;
        if (delta > 0) {
          reportedForPart += delta;
          onDelta(delta);
        }
      },
    });

    if (reportedForPart < part.size) {
      onDelta(part.size - reportedForPart);
    }

    parts.push(new Uint8Array(buffer));
  }

  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  if (file.size && total !== file.size) {
    throw new Error(`模型文件大小不符：期望 ${file.size}，实际 ${total}`);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    merged.set(part, offset);
    offset += part.byteLength;
  }

  return merged.buffer;
}

/**
 * Builds a TranslatorBacking subclass against the dynamically imported
 * Bergamot module. It swaps Mozilla's registry for the npm model packages so
 * every download is versioned, size-checked and cached in the browser.
 */
export function createBergamotBacking(
  Base: new (options?: Record<string, unknown>) => BergamotBackingShape,
  config: BackingOptions,
) {
  return class RinBergamotBacking extends Base {
    private readonly baseUrl: string;
    private readonly onProgress?: BackingOptions["onProgress"];
    private readonly onLog?: BackingOptions["onLog"];

    constructor(options?: Record<string, unknown>) {
      super({ ...options, pivotLanguage: PIVOT_LANGUAGE });
      this.baseUrl = normalizeModelBaseUrl(config.baseUrl);
      this.onProgress = config.onProgress;
      this.onLog = config.onLog;
    }

    async loadModelRegistery() {
      // Bergamot 只用 registry 判断某对语言是否有模型；文件清单由下面的
      // loadTranslationModel 自行拉取，所以这里只需要语言对。
      return BERGAMOT_MODEL_PACKAGES.map(({ from, to }) => ({ from, to }));
    }

    async loadTranslationModel({ from, to }: { from: string; to: string }, options?: LoadOptions) {
      const modelPackage = findModelPackage(from, to);
      if (!modelPackage) {
        throw new Error(`没有可用的离线翻译模型：${from} → ${to}`);
      }

      const root = `${this.baseUrl}${modelPackage.pkg}@${modelPackage.version}/`;
      const pair = `${from}→${to}`;
      const signal = options?.signal;

      const manifest = await loadManifest(root, signal);
      const files = manifest.files;
      const model = files.model;
      const shortlist = files.lex;
      const srcvocab = files.srcvocab ?? files.vocab;
      const trgvocab = files.trgvocab ?? files.vocab;

      if (!model || !shortlist || !srcvocab || !trgvocab) {
        throw new Error(`模型清单缺少必要文件：${pair}`);
      }

      const totalBytes =
        model.size + shortlist.size + srcvocab.size + trgvocab.size;
      let loadedBytes = 0;
      const report = (delta: number) => {
        loadedBytes += Math.max(delta, 0);
        this.onProgress?.({
          pair,
          loaded: Math.min(loadedBytes, totalBytes),
          total: totalBytes,
        });
      };

      const load = async (file: ModelFile) => {
        const buffer = await loadFile(root, file, signal, report);
        const digest = await sha256(buffer);
        if (file.sha256 && digest && digest !== file.sha256) {
          throw new Error(`模型校验失败：${pair} / ${file.parts[0]?.path ?? ""}`);
        }
        return buffer;
      };

      this.onLog?.(`加载 ${pair} 离线模型（${(totalBytes / 1024 / 1024).toFixed(1)} MB）`);

      const modelBuffer = await load(model);
      const shortlistBuffer = await load(shortlist);
      const srcVocabBuffer = await load(srcvocab);
      const trgVocabBuffer = await load(trgvocab);

      report(0);

      return {
        model: modelBuffer,
        shortlist: shortlistBuffer,
        vocabs: [srcVocabBuffer, trgVocabBuffer],
        config: {
          "gemm-precision": manifest.gemmPrecision ?? "int8shiftAlphaAll",
        },
      };
    }
  };
}
