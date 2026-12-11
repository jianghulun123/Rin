import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { powGuard } from "../../core/pow-guard";
import { PowService } from "../pow";
import {
    countLeadingZeroBits,
    getPowConfig,
    issuePowChallenge,
    issuePowPass,
    powDigest,
    verifyPowPass,
    verifyPowSolution,
    type PowConfig,
} from "../../utils/pow";

const SECRET = "test-pow-secret";
const DIFFICULTY = 8;

function createConfig(overrides: Partial<PowConfig> = {}): PowConfig {
    return {
        secret: SECRET,
        difficulty: DIFFICULTY,
        challengeTtlMs: 60_000,
        passTtlMs: 60_000,
        ...overrides,
    };
}

async function solve(challenge: string, difficulty: number): Promise<number> {
    for (let nonce = 0; nonce <= 0xffffffff; nonce += 1) {
        if (countLeadingZeroBits(await powDigest(challenge, nonce)) >= difficulty) {
            return nonce;
        }
    }

    throw new Error("no solution");
}

function createApp() {
    const app = new Hono<{ Bindings: Env }>();
    app.route("/api/pow", PowService());
    app.use("/api/secure/*", powGuard);
    app.post("/api/secure/write", (c) => c.json({ ok: true }));
    return app;
}

const env = {
    JWT_SECRET: SECRET,
    POW_DIFFICULTY: String(DIFFICULTY),
} as unknown as Env;

describe("pow utils", () => {
    test("counts leading zero bits", () => {
        expect(countLeadingZeroBits(new Uint8Array([0x00, 0x0f]))).toBe(12);
        expect(countLeadingZeroBits(new Uint8Array([0xff]))).toBe(0);
        expect(countLeadingZeroBits(new Uint8Array([0x00, 0x00, 0x80]))).toBe(16);
    });

    test("accepts a valid solution and rejects the rest", async () => {
        const config = createConfig();
        const challenge = await issuePowChallenge(config);
        const nonce = await solve(challenge.challenge, challenge.difficulty);

        expect(await verifyPowSolution(config, challenge.challenge, nonce)).toEqual({ ok: true });
        expect((await verifyPowSolution(config, challenge.challenge, nonce + 1)).ok).toBe(false);
        expect((await verifyPowSolution(config, `${challenge.challenge}x`, nonce)).ok).toBe(false);
    });

    test("rejects expired challenges and passes", async () => {
        const expiredChallenge = await issuePowChallenge(createConfig({ challengeTtlMs: -1 }));
        const nonce = await solve(expiredChallenge.challenge, expiredChallenge.difficulty);

        expect(await verifyPowSolution(createConfig(), expiredChallenge.challenge, nonce)).toEqual({
            ok: false,
            reason: "expired",
        });

        const expiredPass = await issuePowPass(createConfig({ passTtlMs: -1 }));
        expect(await verifyPowPass(createConfig(), expiredPass.token)).toBe(false);
    });

    test("difficulty is clamped into a sane range", () => {
        expect(getPowConfig({ JWT_SECRET: SECRET, POW_DIFFICULTY: "99" })?.difficulty).toBe(22);
        expect(getPowConfig({ JWT_SECRET: SECRET, POW_DIFFICULTY: "1" })?.difficulty).toBe(8);
        expect(getPowConfig({ JWT_SECRET: SECRET, POW_ENABLED: "false" })).toBeNull();
        expect(getPowConfig({})).toBeNull();
    });
});

describe("pow routes and guard", () => {
    test("challenge -> verify -> guarded write", async () => {
        const app = createApp();

        const blocked = await app.request("/api/secure/write", { method: "POST" }, env);
        expect(blocked.status).toBe(428);
        expect(blocked.headers.get("x-rin-pow-required")).toBe("1");

        const challengeResponse = await app.request("/api/pow/challenge", {}, env);
        expect(challengeResponse.status).toBe(200);
        const challenge = await challengeResponse.json() as { challenge: string; difficulty: number };

        const nonce = await solve(challenge.challenge, challenge.difficulty);
        const verifyResponse = await app.request(
            "/api/pow/verify",
            {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ challenge: challenge.challenge, nonce }),
            },
            env,
        );
        expect(verifyResponse.status).toBe(200);
        const pass = await verifyResponse.json() as { token: string };

        const allowed = await app.request(
            "/api/secure/write",
            { method: "POST", headers: { "x-rin-pow": pass.token } },
            env,
        );
        expect(allowed.status).toBe(200);

        const tampered = await app.request(
            "/api/secure/write",
            { method: "POST", headers: { "x-rin-pow": `${pass.token}x` } },
            env,
        );
        expect(tampered.status).toBe(428);
    });

    test("reads stay open without a pass", async () => {
        const app = createApp();
        app.get("/api/secure/read", (c) => c.text("ok"));

        const response = await app.request("/api/secure/read", {}, env);
        expect(response.status).toBe(200);
    });

    test("POW_ENABLED=false turns the gate off", async () => {
        const app = createApp();
        const disabledEnv = { ...env, POW_ENABLED: "false" } as unknown as Env;

        expect((await app.request("/api/pow/challenge", {}, disabledEnv)).status).toBe(404);
        expect((await app.request("/api/secure/write", { method: "POST" }, disabledEnv)).status).toBe(200);
    });
});
