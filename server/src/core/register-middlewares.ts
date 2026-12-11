import { cors } from "hono/cors";
import { timing } from "hono/timing";
import { authMiddleware, initContainerMiddleware } from "./hono-middleware";
import { powGuard } from "./pow-guard";
import type { RinApp } from "./app-types";

export function registerMiddlewares(app: RinApp) {
  app.use(
    "*",
    cors({
      origin: (origin) => origin,
      allowMethods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
      allowHeaders: ["content-type", "authorization", "x-csrf-token", "x-rin-pow"],
      maxAge: 600,
      credentials: true,
    }),
  );

  app.use("*", timing({ totalDescription: "" }));
  // Invisible browser proof-of-work: mutating API calls need a short-lived
  // pass. Runs before container init so rejected writes stay cheap.
  app.use("*", powGuard);
  app.use("*", initContainerMiddleware);
  app.use("*", authMiddleware);
}
