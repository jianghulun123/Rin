/**
 * Silent proof-of-work client.
 *
 * On page load (idle time) it fetches a challenge, solves it in a Worker and
 * stores the short-lived pass for the API client to attach to mutating
 * requests. Nothing is shown to the reader; failures are swallowed and simply
 * leave the token empty.
 */
import { solveChallenge } from "./solver";

const STORAGE_KEY = "rin.pow.pass.v1";
const CHALLENGE_URL = "/api/pow/challenge";
const VERIFY_URL = "/api/pow/verify";
const REFRESH_MARGIN_MS = 30_000;

type PowPass = {
  token: string;
  expiresAt: number;
};

type ChallengeResponse = {
  challenge?: string;
  difficulty?: number;
  expiresAt?: number;
};

let cachedPass: PowPass | null | undefined;
let disabled = false;
let inflight: Promise<string | null> | null = null;

function readStoredPass(): PowPass | null {
  if (cachedPass !== undefined) {
    return cachedPass;
  }

  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<PowPass>) : null;

    if (
      parsed &&
      typeof parsed.token === "string" &&
      typeof parsed.expiresAt === "number" &&
      parsed.expiresAt > Date.now() + REFRESH_MARGIN_MS
    ) {
      cachedPass = { token: parsed.token, expiresAt: parsed.expiresAt };
      return cachedPass;
    }
  } catch {
    // Storage can be unavailable (private mode, quota); fall through.
  }

  cachedPass = null;
  return null;
}

function storePass(pass: PowPass) {
  cachedPass = pass;

  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(pass));
  } catch {
    // Keep the in-memory copy even when persistence is blocked.
  }
}

export function getPowToken(): string | null {
  return readStoredPass()?.token ?? null;
}

async function fetchPass(): Promise<string | null> {
  const challengeResponse = await fetch(CHALLENGE_URL, {
    cache: "no-store",
    credentials: "omit",
    headers: { accept: "application/json" },
  });

  if (challengeResponse.status === 404) {
    disabled = true;
    return null;
  }

  if (!challengeResponse.ok) {
    return null;
  }

  const challenge = (await challengeResponse.json()) as ChallengeResponse;
  if (
    typeof challenge.challenge !== "string" ||
    typeof challenge.difficulty !== "number" ||
    typeof challenge.expiresAt !== "number" ||
    challenge.expiresAt <= Date.now()
  ) {
    return null;
  }

  const nonce = await solveChallenge(challenge.challenge, challenge.difficulty);

  const verifyResponse = await fetch(VERIFY_URL, {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ challenge: challenge.challenge, nonce }),
  });

  if (!verifyResponse.ok) {
    return null;
  }

  const pass = (await verifyResponse.json()) as Partial<PowPass>;
  if (typeof pass.token !== "string" || typeof pass.expiresAt !== "number") {
    return null;
  }

  storePass({ token: pass.token, expiresAt: pass.expiresAt });
  return pass.token;
}

export function ensurePowToken(force = false): Promise<string | null> {
  if (disabled) {
    return Promise.resolve(null);
  }

  if (!force) {
    const current = readStoredPass();
    if (current) {
      return Promise.resolve(current.token);
    }
  }

  if (!inflight) {
    inflight = fetchPass()
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }

  return inflight;
}

/**
 * Kick off solving once the page is interactive. `requestIdleCallback` keeps it
 * out of the critical path; the timeout guarantees it still runs on busy pages.
 */
export function startProofOfWork() {
  if (typeof window === "undefined") {
    return;
  }

  const kick = () => {
    void ensurePowToken();
  };

  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  };

  const schedule = () => {
    if (typeof idleWindow.requestIdleCallback === "function") {
      idleWindow.requestIdleCallback(kick, { timeout: 3_000 });
    } else {
      window.setTimeout(kick, 800);
    }
  };

  if (document.readyState === "complete") {
    schedule();
    return;
  }

  window.addEventListener("load", schedule, { once: true });
}
