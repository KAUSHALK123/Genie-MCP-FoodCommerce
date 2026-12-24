import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

function findEvalsDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "evals"),
    path.resolve(process.cwd(), "..", "evals"),
    path.resolve(process.cwd(), "..", "..", "evals"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ c)) return c;
  }
  return null;
}

function readJsonSafe(filePath: string): unknown {
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) return null;
    return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ filePath, "utf8"));
  } catch {
    return null;
  }
}

function readFailureHeadings(evalsDir: string): Array<{ id: string; title: string }> {
  try {
    const logPath = path.join(evalsDir, "FAILURE_LOG.md");
    if (!fs.existsSync(/*turbopackIgnore: true*/ logPath)) return [];
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ logPath, "utf8");
    return raw
      .split("\n")
      .filter((line) => line.startsWith("## FAIL-"))
      .map((line) => {
        const clean = line.replace(/^##\s*/, "").trim();
        const colonIdx = clean.indexOf(":");
        return colonIdx > 0
          ? { id: clean.slice(0, colonIdx).trim(), title: clean.slice(colonIdx + 1).trim() }
          : { id: "FAIL", title: clean };
      });
  } catch {
    return [];
  }
}

export async function GET() {
  const evalsDir = findEvalsDir();
  const resultsDir = evalsDir ? path.join(evalsDir, "results") : null;
  if (!evalsDir || !resultsDir || !fs.existsSync(/*turbopackIgnore: true*/ resultsDir)) {
    return NextResponse.json({
      available: false,
      official: null,
      hidden: null,
      mcpAudit: null,
      perf: null,
      failureNotes: [],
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

  const failureNotes = readFailureHeadings(evalsDir);

  return NextResponse.json(
    {
      available: Boolean(sanitizedOfficial || sanitizedHidden || mcpAudit || perf),
      official: sanitizedOfficial,
      hidden: sanitizedHidden,
      mcpAudit,
      perf,
      failureNotes,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
