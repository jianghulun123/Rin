import { createMiddleware } from "hono/factory";
import { getPowConfig, verifyPowPass } from "../utils/pow";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
// The guard is mounted at the app root, so paths may carry the `/api` prefix.
const POW_PATH_PATTERN = /\/pow\/(?:challenge|verify)$/;

export const powGuard = createMiddleware<{ Bindings: Env }>(async (c, next) => {
    if (!MUTATING_METHODS.has(c.req.method.toUpperCase())) {
        return next();
    }

    if (POW_PATH_PATTERN.test(c.req.path)) {
        return next();
    }

    const config = getPowConfig(c.env);
    if (!config) {
        return next();
    }

    const token = c.req.header("x-rin-pow");
    if (token && await verifyPowPass(config, token)) {
        return next();
    }

    return c.json(
        {
            success: false,
            error: {
                code: "POW_REQUIRED",
                message: "Proof of work required",
            },
        },
        428,
        {
            "cache-control": "no-store",
            "x-rin-pow-required": "1",
        },
    );
});
