import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

function findEvalsResultsDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "evals", "results"),
    path.resolve(process.cwd(), "..", "evals", "results"),
    path.resolve(process.cwd(), "..", "..", "evals", "results"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function readJsonSafe(filePath: string): unknown {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

export async function GET() {
  const resultsDir = findEvalsResultsDir();
  if (!resultsDir) {
    return NextResponse.json({
      available: false,
      official: null,
      hidden: null,
      mcpAudit: null,
      perf: null,
    });
  }

  const officialRaw = readJsonSafe(path.join(resultsDir, "official-intents.json")) as {
    summary?: unknown;
    results?: Array<Record<string, unknown>>;
  } | null;
  const hiddenRaw = readJsonSafe(path.join(resultsDir, "hidden-style-tests.json")) as {
    summary?: unknown;
    results?: Array<Record<string, unknown>>;
  } | null;
  const mcpAudit = readJsonSafe(path.join(resultsDir, "mcp-audit.json"));
  const perf = readJsonSafe(path.join(resultsDir, "perf-metrics.json"));

  // Sanitize any user-level metadata (only expose prompt, profile diet/city/allergens, assertions, latency, model, tools)
  const sanitizedOfficial = officialRaw
    ? {
        summary: officialRaw.summary ?? null,
        results: (officialRaw.results ?? []).map((r) => ({
          intentId: r.intentId,
          profile: r.profile,
          prompt: r.prompt,
          status: r.status,
          toolCallCount: r.toolCallCount,
          actualToolSequence: r.actualToolSequence,
          passedAssertions: r.passedAssertions,
          failedAssertions: r.failedAssertions,
          violations: r.violations,
          model: r.model,
          totalTokens: r.totalTokens,
          latencyMs: r.latencyMs,
        })),
      }
    : null;

  const sanitizedHidden = hiddenRaw
    ? {
        summary: hiddenRaw.summary ?? null,
        results: (hiddenRaw.results ?? []).map((r) => ({
          id: r.id,
          category: r.category,
          description: r.description,
          status: r.status,
          passedAssertions: r.passedAssertions,
          failedAssertions: r.failedAssertions,
          totalLatencyMs: r.totalLatencyMs,
          totalTokens: r.totalTokens,
        })),
      }
    : null;

  return NextResponse.json(
    {
      available: Boolean(sanitizedOfficial || sanitizedHidden || mcpAudit || perf),
      official: sanitizedOfficial,
      hidden: sanitizedHidden,
      mcpAudit,
      perf,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
