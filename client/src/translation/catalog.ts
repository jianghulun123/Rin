/**
 * Bergamot model packages.
 *
 * Each entry maps a Bergamot language pair to the npm package that mirrors
 * Mozilla's Firefox Translations model. Model files stay out of this repo:
 * the browser downloads them from `translation.model_base_url` on first use
 * and keeps them in Cache Storage, so later visits work offline.
 *
 * `zh-TW` has no dedicated model; the engine translates to `zh` and converts
 * the result with OpenCC.
 */
export type BergamotModelPackage = {
  from: string;
  to: string;
  pkg: string;
  version: string;
};

export const BERGAMOT_MODEL_PACKAGES: BergamotModelPackage[] = [
  { from: "en", to: "zh", pkg: "@langle/mt-en-zh", version: "2026.1125.0" },
  { from: "en", to: "ja", pkg: "@langle/mt-en-ja", version: "2026.1125.0" },
  { from: "en", to: "de", pkg: "@langle/mt-en-de", version: "2026.1125.0" },
  { from: "en", to: "ru", pkg: "@langle/mt-en-ru", version: "2026.1125.0" },
  { from: "zh", to: "en", pkg: "@langle/mt-zh-en", version: "2026.1207.0" },
  { from: "ja", to: "en", pkg: "@langle/mt-ja-en", version: "2026.1207.0" },
  { from: "de", to: "en", pkg: "@langle/mt-de-en", version: "2026.1125.0" },
  { from: "ru", to: "en", pkg: "@langle/mt-ru-en", version: "2026.1207.0" },
];

export const PIVOT_LANGUAGE = "en";

/** Marks the article cache and model cache so a schema change can invalidate both. */
export const TRANSLATION_CACHE_VERSION = "v1";

export const DEFAULT_MODEL_BASE_URL = "https://cdn.jsdelivr.net/npm/";

export function normalizeModelBaseUrl(value: string | undefined | null): string {
  const trimmed = (value ?? "").trim();
  const base = trimmed || DEFAULT_MODEL_BASE_URL;
  return base.endsWith("/") ? base : `${base}/`;
}

export function findModelPackage(from: string, to: string): BergamotModelPackage | undefined {
  return BERGAMOT_MODEL_PACKAGES.find((item) => item.from === from && item.to === to);
}

/** Returns the model chain Bergamot would load, e.g. zh->ja becomes [zh->en, en->ja]. */
export function resolveModelChain(from: string, to: string): BergamotModelPackage[] {
  const direct = findModelPackage(from, to);
  if (direct) {
    return [direct];
  }

  const outbound = findModelPackage(from, PIVOT_LANGUAGE);
  const inbound = findModelPackage(PIVOT_LANGUAGE, to);

  if (outbound && inbound) {
    return [outbound, inbound];
  }

  return [];
}
