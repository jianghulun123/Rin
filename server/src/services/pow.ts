import { Hono } from "hono";
import type { Variables } from "../core/hono-types";
import { getPowConfig, issuePowChallenge, issuePowPass, verifyPowSolution } from "../utils/pow";

export function PowService(): Hono<{
    Bindings: Env;
    Variables: Variables;
}> {
    const app = new Hono<{
        Bindings: Env;
        Variables: Variables;
    }>();

    app.get("/challenge", async (c) => {
        const config = getPowConfig(c.env);
        if (!config) {
            return c.json({ enabled: false }, 404, { "cache-control": "no-store" });
        }

        return c.json(await issuePowChallenge(config), 200, { "cache-control": "no-store" });
    });

    app.post("/verify", async (c) => {
        const config = getPowConfig(c.env);
        if (!config) {
            return c.json({ enabled: false }, 404, { "cache-control": "no-store" });
        }

        const body = await c.req.json().catch(() => null) as
            | { challenge?: string; nonce?: number }
            | null;

        if (!body || typeof body.challenge !== "string" || typeof body.nonce !== "number") {
            return c.json(
                {
                    success: false,
                    error: { code: "BAD_REQUEST", message: "challenge and nonce are required" },
                },
                400,
                { "cache-control": "no-store" },
            );
        }

        const result = await verifyPowSolution(config, body.challenge, body.nonce);
        if (!result.ok) {
            return c.json(
                {
                    success: false,
                    error: {
                        code: "POW_INVALID",
                        message: result.reason === "expired"
                            ? "The challenge has expired"
                            : "The submitted solution is invalid",
                    },
                },
                400,
                { "cache-control": "no-store" },
            );
        }

        return c.json(await issuePowPass(config), 200, { "cache-control": "no-store" });
    });

    return app;
}
