/**
 * Lightweight script-based language detection.
 *
 * Article translation only needs to pick the right Bergamot model, and the
 * blog's supported sources are limited, so a small heuristic beats shipping a
 * full language-identification model to every visitor.
 */
export function detectLanguage(input: string | null | undefined): string | null {
  const text = (input ?? "").slice(0, 6000);
  if (!text.trim()) {
    return null;
  }

  const kana = (text.match(/[\u3040-\u30ff]/g) ?? []).length;
  const han = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const cyrillic = (text.match(/[\u0400-\u04ff]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z\u00c0-\u024f]/g) ?? []).length;

  if (kana >= 4 || (kana > 0 && kana * 20 > han)) {
    return "ja";
  }

  if (han >= 12) {
    return "zh";
  }

  if (cyrillic >= 12) {
    return "ru";
  }

  if (latin >= 20) {
    const germanHints = (text.match(/[äöüß]/gi) ?? []).length;
    if (germanHints >= 2) {
      return "de";
    }

    const germanWords = (
      text.match(/\b(der|die|das|und|ist|nicht|ein|eine|mit|für|auf|dem|den|des|ich|wir|sie|sich)\b/gi) ?? []
    ).length;
    const englishWords = (
      text.match(/\b(the|and|is|are|was|were|this|that|with|for|from|you|not|have|has|will)\b/gi) ?? []
    ).length;

    if (germanWords >= 3 && germanWords > englishWords) {
      return "de";
    }

    return "en";
  }

  return null;
}
