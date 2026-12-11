/**
 * Runs the proof-of-work search, preferring a Worker so the UI thread stays
 * free. Every path is best-effort: a failure simply means the next mutating
 * request answers 428 and the API client retries after another attempt.
 */
import { leadingZeroBits, sha256 } from "./sha256";

const MAX_NONCE = 0xffffffff;
const WORKER_TIMEOUT_MS = 45_000;
const MAIN_THREAD_TIMEOUT_MS = 60_000;
const FALLBACK_YIELD_INTERVAL = 8192;

export function solveOnMainThread(challenge: string, difficulty: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const prefix = new TextEncoder().encode(`${challenge}:`);
    const buffer = new Uint8Array(prefix.length + 10);
    buffer.set(prefix);

    const startedAt = Date.now();
    let nonce = 0;

    const step = () => {
      const deadline = nonce + FALLBACK_YIELD_INTERVAL;

      for (; nonce <= MAX_NONCE && nonce < deadline; nonce += 1) {
        const digits = String(nonce);
        for (let index = 0; index < digits.length; index += 1) {
          buffer[prefix.length + index] = digits.charCodeAt(index);
        }

        if (leadingZeroBits(sha256(buffer.subarray(0, prefix.length + digits.length))) >= difficulty) {
          resolve(nonce);
          return;
        }
      }

      if (nonce > MAX_NONCE) {
        reject(new Error("proof of work exhausted"));
        return;
      }

      if (Date.now() - startedAt > MAIN_THREAD_TIMEOUT_MS) {
        reject(new Error("proof of work timed out"));
        return;
      }

      setTimeout(step, 0);
    };

    step();
  });
}

function solveInWorker(challenge: string, difficulty: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./pow.worker.ts", import.meta.url), { type: "module" });
    let settled = false;

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      callback();
    };

    const timer = setTimeout(() => {
      finish(() => reject(new Error("proof of work timed out")));
    }, WORKER_TIMEOUT_MS);

    worker.onmessage = (event: MessageEvent<{ type?: string; nonce?: number }>) => {
      const data = event.data;
      if (data?.type === "solved" && typeof data.nonce === "number") {
        finish(() => resolve(data.nonce as number));
      } else if (data?.type === "error") {
        finish(() => reject(new Error("proof of work failed")));
      }
    };

    worker.onerror = () => {
      finish(() => reject(new Error("proof of work worker failed")));
    };

    worker.postMessage({ challenge, difficulty });
  });
}

export async function solveChallenge(challenge: string, difficulty: number): Promise<number> {
  if (typeof Worker === "undefined") {
    return solveOnMainThread(challenge, difficulty);
  }

  try {
    return await solveInWorker(challenge, difficulty);
  } catch {
    return solveOnMainThread(challenge, difficulty);
  }
}
