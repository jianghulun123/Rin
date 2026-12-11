import type { AIModelInfo, AIModelListResponse } from "@rin/api";

/**
 * Built-in Workers AI chat models used when the Cloudflare model-search API is
 * not configured. IDs are kept as full `@cf/...` identifiers so they can be
 * passed to env.AI.run() unchanged.
 */
export const BUILTIN_WORKER_AI_MODELS: AIModelInfo[] = [
    {
        id: "@cf/meta/llama-3.1-8b-instruct-fp8-fast",
        name: "Llama 3.1 8B Instruct (fast)",
        description: "Fast, low-cost general-purpose chat model.",
    },
    {
        id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        name: "Llama 3.3 70B Instruct (fast)",
        description: "Higher quality chat model with higher neuron cost.",
    },
    {
        id: "@cf/meta/llama-3.1-8b-instruct",
        name: "Llama 3.1 8B Instruct",
        description: "Standard fp16 Llama 3.1 8B instruct model.",
    },
    {
        id: "@cf/google/gemma-4-26b-a4b-it",
        name: "Gemma 4 26B A4B IT",
        description: "Google Gemma 4 instruction-tuned model.",
    },
    {
        id: "@cf/qwen/qwen3.8-27b",
        name: "Qwen 3.8 27B",
        description: "Qwen instruction-tuned model with strong multilingual output.",
    },
    {
        id: "@cf/zai-org/glm-4.7-flash",
        name: "GLM 4.7 Flash",
        description: "Fast multilingual GLM model.",
    },
    {
        id: "@cf/openai/gpt-oss-120b",
        name: "GPT-OSS 120B",
        description: "OpenAI open-weights reasoning model.",
    },
    {
        id: "@cf/deepseek-ai/deepseek-v4.1-flash-1017",
        name: "DeepSeek V4.1 Flash",
        description: "DeepSeek multimodal model with a long context window.",
    },
];

type CloudflareModelRecord = {
    id?: unknown;
    name?: unknown;
    description?: unknown;
    task?: unknown;
    task_name?: unknown;
};

type CloudflareModelSearchResponse = {
    success?: boolean;
    result?: unknown;
    errors?: Array<{ message?: string }>;
};

const CACHE_TTL_MS = 10 * 60_000;

let cache: {
    accountId: string;
    expiresAt: number;
    models: AIModelInfo[];
} | null = null;

function readTaskName(record: CloudflareModelRecord): string {
    if (typeof record.task_name === "string") {
        return record.task_name;
    }

    if (typeof record.task === "string") {
        return record.task;
    }

    if (record.task && typeof record.task === "object") {
        const name = (record.task as { name?: unknown }).name;
        if (typeof name === "string") {
            return name;
        }
    }

    return "";
}

export function parseCloudflareAIModels(input: unknown): AIModelInfo[] {
    if (!Array.isArray(input)) {
        return [];
    }

    const seen = new Set<string>();
    const models: AIModelInfo[] = [];

    for (const item of input) {
        if (!item || typeof item !== "object") {
            continue;
        }

        const record = item as CloudflareModelRecord;
        if (typeof record.id !== "string" || !record.id.startsWith("@cf/")) {
            continue;
        }

        const task = readTaskName(record);
        if (task && !/text[\s-]?generation/i.test(task)) {
            continue;
        }

        if (seen.has(record.id)) {
            continue;
        }

        seen.add(record.id);
        models.push({
            id: record.id,
            name: typeof record.name === "string" && record.name.trim() ? record.name.trim() : record.id,
            ...(typeof record.description === "string" && record.description.trim()
                ? { description: record.description.trim() }
                : {}),
        });
    }

    return models.sort((left, right) => left.name.localeCompare(right.name));
}

export function resetWorkerAIModelCache() {
    cache = null;
}

/**
 * Returns the Workers AI model list, trying Cloudflare first when the account
 * ID and an AI-capable token are available. Any failure falls back to the
 * bundled list so the settings page always has usable options.
 */
export async function listWorkerAIModels(
    env: Env,
    refresh = false,
): Promise<AIModelListResponse> {
    const accountId = (env.CLOUDFLARE_ACCOUNT_ID || "").trim();
    const token = (env.CLOUDFLARE_AI_API_TOKEN || env.CLOUDFLARE_API_TOKEN || "").trim();

    if (!accountId || !token) {
        return {
            source: "builtin",
            models: BUILTIN_WORKER_AI_MODELS,
            warning: "Cloudflare account ID or AI API token is not configured.",
        };
    }

    if (!refresh && cache && cache.accountId === accountId && cache.expiresAt > Date.now()) {
        return { source: "cloudflare", models: cache.models };
    }

    try {
        const url = new URL(
            `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/models/search`,
        );
        url.searchParams.set("task", "Text Generation");
        url.searchParams.set("hide_experimental", "true");
        url.searchParams.set("per_page", "200");

        const response = await fetch(url.toString(), {
            headers: {
                accept: "application/json",
                authorization: `Bearer ${token}`,
            },
            signal: AbortSignal.timeout(8_000),
        });

        const data = (await response.json()) as CloudflareModelSearchResponse;
        if (!response.ok || data.success === false) {
            const detail = data.errors?.find((error) => error.message)?.message;
            throw new Error(detail || `Cloudflare model search failed with ${response.status}`);
        }

        const models = parseCloudflareAIModels(data.result);
        if (models.length === 0) {
            throw new Error("Cloudflare returned no text-generation models");
        }

        cache = {
            accountId,
            expiresAt: Date.now() + CACHE_TTL_MS,
            models,
        };

        return { source: "cloudflare", models };
    } catch (error) {
        console.error("[AI Models] Failed to fetch Cloudflare model list:", error);
        return {
            source: "builtin",
            models: BUILTIN_WORKER_AI_MODELS,
            warning: error instanceof Error ? error.message : String(error),
        };
    }
}
