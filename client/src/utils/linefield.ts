export type LineFieldBar = 1 | 2 | 3 | 4;

function hashString(value: string): number {
  let hash = 2_166_136_261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }

  return hash >>> 0;
}

/**
 * Turns any stable string into a four-step vertical line field. Only 1–4px
 * widths are allowed: a continuous ramp would lose the mechanical rhythm.
 */
export function buildLineField(seed: string, count = 36): LineFieldBar[] {
  let state = hashString(seed) || 1;

  return Array.from({ length: count }, () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return ((state % 4) + 1) as LineFieldBar;
  });
}

export function lineFieldThemeIndex(seed: string): 0 | 1 | 2 {
  return (hashString(seed) % 3) as 0 | 1 | 2;
}
