/**
 * Browser proof-of-work gate.
 *
 * The server hands out a signed challenge, the browser burns a little CPU to
 * find a nonce whose SHA-256 digest has `difficulty` leading zero bits, and the
 * server trades a valid solution for a short-lived pass token. Mutating API
 * requests must carry that pass, so ordinary readers never see a prompt while
 * scripted traffic pays the compute cost.
 */

const KEY_CACHE = new Map<string, Promise<CryptoKey>>();
const encoder = new TextEncoder();

export type PowConfig = {
    secret: string;
    difficulty: number;
    challengeTtlMs: number;
    passTtlMs: number;
};

type PowEnv = {
    POW_ENABLED?: string;
    POW_SECRET?: string;
    POW_DIFFICULTY?: string;
    JWT_SECRET?: string;
};

export type PowChallenge = {
    challenge: string;
    difficulty: number;
    expiresAt: number;
};

export type PowPass = {
    token: string;
    expiresAt: number;
};

export type PowSolutionResult =
    | { ok: true }
    | { ok: false; reason: "invalid" | "expired" | "unsolved" };

function readValue(value?: string): string {
    return typeof value === "string" ? value.trim() : "";
}

function clampDifficulty(value?: string): number {
    const parsed = Number.parseInt(readValue(value), 10);
    if (!Number.isFinite(parsed)) {
        return 16;
    }

    return Math.min(22, Math.max(8, parsed));
}

export function getPowConfig(env: PowEnv): PowConfig | null {
    const enabled = readValue(env.POW_ENABLED).toLowerCase();
    if (enabled === "false" || enabled === "0" || enabled === "off") {
        return null;
    }

    const secret = readValue(env.POW_SECRET) || readValue(env.JWT_SECRET);
    if (!secret) {
        return null;
    }

    return {
        secret,
        difficulty: clampDifficulty(env.POW_DIFFICULTY),
        challengeTtlMs: 120_000,
        passTtlMs: 20 * 60_000,
    };
}

function bytesToBase64Url(bytes: Uint8Array): string {
    let binary = "";
    const chunk = 0x8000;

    for (let index = 0; index < bytes.length; index += chunk) {
        binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
    }

    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(value: string): Uint8Array {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
}

function randomHex(byteLength: number): string {
    const bytes = new Uint8Array(byteLength);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function importKey(secret: string): Promise<CryptoKey> {
    let cached = KEY_CACHE.get(secret);
    if (!cached) {
        cached = crypto.subtle.importKey(
            "raw",
            encoder.encode(secret),
            { name: "HMAC", hash: "SHA-256" },
            false,
            ["sign", "verify"],
        );
        KEY_CACHE.set(secret, cached);
    }

    return cached;
}

async function sign(payload: string, secret: string): Promise<string> {
    const key = await importKey(secret);
    const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
    return bytesToBase64Url(new Uint8Array(signature));
}

async function verifySignature(payload: string, signature: string, secret: string): Promise<boolean> {
    try {
        const key = await importKey(secret);
        return await crypto.subtle.verify(
            "HMAC",
            key,
            base64UrlToBytes(signature) as BufferSource,
            encoder.encode(payload),
        );
    } catch {
        return false;
    }
}

function splitToken(token: string): { payload: string; signature: string } | null {
    const separator = token.indexOf(".");
    if (separator <= 0 || separator === token.length - 1) {
        return null;
    }

    const payload = token.slice(0, separator);
    const signature = token.slice(separator + 1);
    if (signature.includes(".")) {
        return null;
    }

    return { payload, signature };
}

export function countLeadingZeroBits(bytes: Uint8Array): number {
    let bits = 0;

    for (const byte of bytes) {
        if (byte === 0) {
            bits += 8;
            continue;
        }

        bits += Math.clz32(byte) - 24;
        break;
    }

    return bits;
}

export async function powDigest(challenge: string, nonce: number): Promise<Uint8Array> {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`${challenge}:${nonce}`));
    return new Uint8Array(digest);
}

export async function issuePowChallenge(config: PowConfig): Promise<PowChallenge> {
    const challengeId = randomHex(16);
    const expiresAt = Date.now() + config.challengeTtlMs;
    const payload = JSON.stringify({
        v: 1,
        k: "c",
        c: challengeId,
        d: config.difficulty,
        exp: expiresAt,
    });

    return {
        challenge: `${payload}.${await sign(payload, config.secret)}`,
        difficulty: config.difficulty,
        expiresAt,
    };
}

export async function verifyPowSolution(
    config: PowConfig,
    challenge: string,
    nonce: number,
): Promise<PowSolutionResult> {
    const token = readValue(challenge);
    const parts = splitToken(token);
    if (!parts) {
        return { ok: false, reason: "invalid" };
    }

    if (!(await verifySignature(parts.payload, parts.signature, config.secret))) {
        return { ok: false, reason: "invalid" };
    }

    let payload: { v?: number; k?: string; c?: string; d?: number; exp?: number };
    try {
        payload = JSON.parse(parts.payload);
    } catch {
        return { ok: false, reason: "invalid" };
    }

    if (payload.v !== 1 || payload.k !== "c" || typeof payload.c !== "string" || typeof payload.d !== "number") {
        return { ok: false, reason: "invalid" };
    }

    if (typeof payload.exp !== "number" || payload.exp <= Date.now()) {
        return { ok: false, reason: "expired" };
    }

    if (!Number.isSafeInteger(nonce) || nonce < 0 || nonce > 0xffffffff) {
        return { ok: false, reason: "invalid" };
    }

    const digest = await powDigest(token, nonce);
    if (countLeadingZeroBits(digest) < payload.d) {
        return { ok: false, reason: "unsolved" };
    }

    return { ok: true };
}

export async function issuePowPass(config: PowConfig): Promise<PowPass> {
    const expiresAt = Date.now() + config.passTtlMs;
    const payload = JSON.stringify({ v: 1, k: "p", exp: expiresAt });

    return {
        token: `${payload}.${await sign(payload, config.secret)}`,
        expiresAt,
    };
}

export async function verifyPowPass(config: PowConfig, token: string): Promise<boolean> {
    const parts = splitToken(readValue(token));
    if (!parts) {
        return false;
    }

    if (!(await verifySignature(parts.payload, parts.signature, config.secret))) {
        return false;
    }

    try {
        const payload = JSON.parse(parts.payload) as { v?: number; k?: string; exp?: number };
        return payload.v === 1 && payload.k === "p" && typeof payload.exp === "number" && payload.exp > Date.now();
    } catch {
        return false;
    }
}
