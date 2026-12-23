import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

function loadNearestEnv(): void {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    const candidate = path.join(dir, ".env");
    if (fs.existsSync(candidate)) {
      dotenv.config({ path: candidate });
      return;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
}

loadNearestEnv();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_DATABASE_URL: z.string().optional(),
  TEST_DATABASE_URL: z.string().optional(),
  TEST_DIRECT_DATABASE_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  CONFIRMATION_TTL_SECONDS: z.coerce.number().int().min(10).max(3600).default(300),
  HIGH_VALUE_THRESHOLD_PAISE: z.coerce.number().int().positive().default(200_000),
  WEB_APP_URL: z.string().default("http://localhost:3000"),
  SIM_TIME_SCALE: z.coerce.number().positive().default(1),
  LLM_PROVIDER: z.enum(["google", "groq"]).default("groq"),
  LLM_MODEL: z.string().trim().min(1).default("openai/gpt-oss-120b"),
  GEMINI_API_KEY: z.string().optional().default(""),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional().default(""),
  FALLBACK_LLM_PROVIDER: z.enum(["google", "groq", "none"]).default("groq"),
  FALLBACK_LLM_MODEL: z.string().trim().min(1).default("openai/gpt-oss-20b"),
  GROQ_API_KEY: z.string().optional().default(""),
  MCP_SERVER_URL: z.string().url().optional(),
  AGENT_MAX_STEPS: z.coerce.number().int().min(1).max(20).default(8),
  AGENT_TIMEOUT_MS: z.coerce.number().int().min(3000).max(120000).default(25000),
  AGENT_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(128).max(8192).default(1024),
});

export type AppEnv = z.infer<typeof envSchema> & {
  ACTIVE_DATABASE_URL: string;
};

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  const data = parsed.data;
  let activeDbUrl = data.DATABASE_URL;
  if (data.NODE_ENV === "test") {
    if (!data.TEST_DATABASE_URL) {
      throw new Error("TEST_DATABASE_URL is required when NODE_ENV=test");
    }
    if (data.TEST_DATABASE_URL === data.DATABASE_URL) {
      throw new Error(
        "Safety abort: TEST_DATABASE_URL must never equal production/main DATABASE_URL",
      );
    }
    activeDbUrl = data.TEST_DATABASE_URL;
  }

  cachedEnv = {
    ...data,
    ACTIVE_DATABASE_URL: activeDbUrl,
  };
  return cachedEnv;
}

export function resetEnvCacheForTesting(): void {
  cachedEnv = null;
}
