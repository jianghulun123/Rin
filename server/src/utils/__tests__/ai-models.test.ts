import { afterEach, describe, expect, test } from "bun:test";
import {
    BUILTIN_WORKER_AI_MODELS,
    listWorkerAIModels,
    parseCloudflareAIModels,
    resetWorkerAIModelCache,
} from "../ai-models";

const originalFetch = global.fetch;

afterEach(() => {
    global.fetch = originalFetch;
    resetWorkerAIModelCache();
});

describe("parseCloudflareAIModels", () => {
    test("keeps text-generation models and drops other tasks/duplicates", () => {
        const models = parseCloudflareAIModels([
            { id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", name: "Llama 3.3", task: { name: "Text Generation" } },
            { id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", name: "Duplicate", task: "Text Generation" },
            { id: "@cf/baai/bge-base-en-v1.5", name: "BGE", task: "Text Embeddings" },
            { id: "not-a-cloudflare-model", name: "Nope" },
            { id: "@cf/qwen/qwen3.8-27b", name: "Qwen 3.8" },
        ]);

        expect(models.map((model) => model.id)).toEqual([
            "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
            "@cf/qwen/qwen3.8-27b",
        ]);
        expect(models[1].name).toBe("Qwen 3.8");
    });
});

describe("listWorkerAIModels", () => {
    test("falls back to built-in models without credentials", async () => {
        const result = await listWorkerAIModels({} as Env);

        expect(result.source).toBe("builtin");
        expect(result.models).toEqual(BUILTIN_WORKER_AI_MODELS);
        expect(result.warning).toBeTruthy();
    });

    test("fetches and caches the live Cloudflare list", async () => {
        let calls = 0;
        global.fetch = (async () => {
            calls += 1;
            return new Response(JSON.stringify({
                success: true,
                result: [
                    { id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", name: "Llama 3.3", task: "Text Generation" },
                    { id: "@cf/qwen/qwen3.8-27b", name: "Qwen 3.8", task: "Text Generation" },
                ],
            }), { status: 200 });
        }) as typeof fetch;

        const env = {
            CLOUDFLARE_ACCOUNT_ID: "account-id",
            CLOUDFLARE_AI_API_TOKEN: "token",
        } as Env;

        const first = await listWorkerAIModels(env);
        const second = await listWorkerAIModels(env);

        expect(first.source).toBe("cloudflare");
        expect(first.models).toHaveLength(2);
        expect(second.models).toHaveLength(2);
        expect(calls).toBe(1);
    });

    test("uses the built-in list when Cloudflare rejects the request", async () => {
        global.fetch = (async () => new Response(JSON.stringify({
            success: false,
            errors: [{ message: "Authentication error" }],
        }), { status: 403 })) as typeof fetch;

        const result = await listWorkerAIModels({
            CLOUDFLARE_ACCOUNT_ID: "account-id",
            CLOUDFLARE_AI_API_TOKEN: "bad-token",
        } as Env);

        expect(result.source).toBe("builtin");
        expect(result.models).toEqual(BUILTIN_WORKER_AI_MODELS);
    });
});
