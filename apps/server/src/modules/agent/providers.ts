import type { LanguageModel } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { AppError, ERROR_CODES } from "@twiggy/shared";
import { getEnv } from "../../config/env.js";
import type { GenieProviderName } from "./types.js";

export interface ResolvedModelCandidate {
  provider: GenieProviderName;
  modelId: string;
  model: LanguageModel;
}

const MODEL_PRICE_PER_1M_USD: Record<string, { input: number; output: number }> = {
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  "gemini-2.5-flash-lite": { input: 0.1, output: 0.4 },
  "gemini-2.5-pro": { input: 1.25, output: 10.0 },
  "gemini-2.0-flash": { input: 0.1, output: 0.4 },
  "gemini-3-flash-preview": { input: 0.3, output: 2.5 },
  "openai/gpt-oss-120b": { input: 0.15, output: 0.6 },
  "openai/gpt-oss-20b": { input: 0.075, output: 0.3 },
  "openai/gpt-oss-safeguard-20b": { input: 0.075, output: 0.3 },
  "qwen/qwen3.8-27b": { input: 0.8, output: 4.0 },
  "qwen/qwen3.6-27b": { input: 0.8, output: 4.0 },
};

export function estimateModelCostUsd(
  provider: string,
  modelId: string,
  promptTokens: number,
  completionTokens: number,
): number {
  if (provider === "mock") return 0;
  const pricing = MODEL_PRICE_PER_1M_USD[modelId] ?? { input: 0.3, output: 2.5 };
  const cost =
    (Math.max(0, promptTokens) * pricing.input + Math.max(0, completionTokens) * pricing.output) /
    1_000_000;
  return Number(cost.toFixed(6));
}

function buildProviderModel(provider: "google" | "groq", modelId: string): LanguageModel | null {
  const env = getEnv();

  if (provider === "google") {
    const apiKey = env.GEMINI_API_KEY?.trim() || env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
    if (!apiKey) return null;
    const google = createGoogleGenerativeAI({ apiKey });
    return google(modelId);
  }

  const groqKey = env.GROQ_API_KEY?.trim();
  if (!groqKey) return null;
  const groq = createGroq({ apiKey: groqKey });
  return groq(modelId);
}

/**
 * Resolves ordered LLM candidates (primary + optional fallback),
 * or returns an injected mock/test model when supplied by tests/evals.
 */
export function resolveAgentModels(modelOverride?: LanguageModel): ResolvedModelCandidate[] {
  if (modelOverride) {
    const modelId =
      typeof modelOverride === "string"
        ? modelOverride
        : ((modelOverride as { modelId?: string }).modelId ?? "mock-model");
    return [{ provider: "mock", modelId, model: modelOverride }];
  }

  const env = getEnv();
  const candidates: ResolvedModelCandidate[] = [];

  const primary = buildProviderModel(env.LLM_PROVIDER, env.LLM_MODEL);
  if (primary) {
    candidates.push({
      provider: env.LLM_PROVIDER,
      modelId: env.LLM_MODEL,
      model: primary,
    });
  }

  if (
    env.FALLBACK_LLM_PROVIDER !== "none" &&
    (env.FALLBACK_LLM_PROVIDER !== env.LLM_PROVIDER || env.FALLBACK_LLM_MODEL !== env.LLM_MODEL)
  ) {
    const fallback = buildProviderModel(env.FALLBACK_LLM_PROVIDER, env.FALLBACK_LLM_MODEL);
    if (fallback) {
      candidates.push({
        provider: env.FALLBACK_LLM_PROVIDER,
        modelId: env.FALLBACK_LLM_MODEL,
        model: fallback,
      });
    }
  }

  // Add tertiary Groq model with separate per-model TPM bucket on free-tier workloads
  if (env.LLM_PROVIDER === "groq" && env.GROQ_API_KEY?.trim()) {
    const tertiaryId = "qwen/qwen3.8-27b";
    if (!candidates.some((c) => c.modelId === tertiaryId)) {
      const tertiary = buildProviderModel("groq", tertiaryId);
      if (tertiary) {
        candidates.push({ provider: "groq", modelId: tertiaryId, model: tertiary });
      }
    }
  }

  if (candidates.length === 0) {
    throw new AppError(
      ERROR_CODES.LLM_UNAVAILABLE,
      "No LLM API key is configured. Set GEMINI_API_KEY or GROQ_API_KEY in .env to enable Genie chat.",
      503,
    );
  }

  return candidates;
}

/**
 * Checks whether a provider failure is transient (429 / 5xx / timeout / connection error)
 * and eligible for automatic fallback to the secondary provider before tokens commit.
 */
export function isTransientLlmError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  const statusCode = (err as { statusCode?: number }).statusCode;
  if (statusCode !== undefined && (statusCode === 429 || statusCode >= 500)) {
    return true;
  }
  return (
    msg.includes("429") ||
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("timeout") ||
    msg.includes("temporarily unavailable") ||
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("econnreset")
  );
}
