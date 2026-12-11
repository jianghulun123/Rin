/// <reference lib="webworker" />
/**
 * Proof-of-work search worker. The main thread never blocks; if this file
 * cannot load (old browser, strict CSP) the client falls back to a chunked
 * main-thread search.
 */
import { leadingZeroBits, sha256 } from "./sha256";

type SolveRequest = {
  challenge: string;
  difficulty: number;
};

const MAX_NONCE = 0xffffffff;
const PROGRESS_INTERVAL = 8192;
const TIMEOUT_MS = 60_000;

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<SolveRequest>) => {
  const { challenge, difficulty } = event.data ?? {};
  if (typeof challenge !== "string" || typeof difficulty !== "number") {
    scope.postMessage({ type: "error", message: "invalid challenge" });
    return;
  }

  const prefix = new TextEncoder().encode(`${challenge}:`);
  const buffer = new Uint8Array(prefix.length + 10);
  buffer.set(prefix);

  const startedAt = Date.now();

  for (let nonce = 0; nonce <= MAX_NONCE; nonce += 1) {
    const digits = String(nonce);
    for (let index = 0; index < digits.length; index += 1) {
      buffer[prefix.length + index] = digits.charCodeAt(index);
    }

    const input = buffer.subarray(0, prefix.length + digits.length);
    if (leadingZeroBits(sha256(input)) >= difficulty) {
      scope.postMessage({ type: "solved", nonce });
      return;
    }

    if ((nonce & (PROGRESS_INTERVAL - 1)) === 0) {
      scope.postMessage({ type: "progress", attempts: nonce + 1 });

      if (Date.now() - startedAt > TIMEOUT_MS) {
        scope.postMessage({ type: "error", message: "timeout" });
        return;
      }
    }
  }

  scope.postMessage({ type: "error", message: "exhausted" });
};
