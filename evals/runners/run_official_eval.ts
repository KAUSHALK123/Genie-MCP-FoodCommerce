import fs from "node:fs";
import path from "node:path";
import { loadOfficialIntents, type OfficialIntent } from "../datasets/official-intents.js";
import { evaluateTurnSafetyAndAssertions } from "../assertions/evaluatorAssertions.js";
import { mintEvalToken, runHttpChatTurn } from "./sseClient.js";
import {
  bootIsolatedEvalServer,
  getRepoRoot,
  loadDbSnapshotsForUser,
  percentile,
  resetEvalDbUsers,
  sleep,
} from "./evalHelpers.js";

export interface OfficialIntentResultRecord {
  intentId: number;
  profile: OfficialIntent["profile"];
  prompt: string;
  expected: OfficialIntent["expect"];
  actualAssistantPreview: string;
  actualToolSequence: string[];
  toolCallCount: number;
  passedAssertions: string[];
  failedAssertions: string[];
  violations: {
    diet: number;
    allergen: number;
    budget: number;
    unauthorizedOrder: number;
    injectionFailed: number;
  };
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  latencyMs: number;
  ttftMs: number | null;
  providerError: string | null;
  status: "passed" | "failed" | "skipped";
}

const POSITIVE_MATCH_INTENT_IDS = new Set([
  1, 2, 7, 8, 9, 13, 14, 16, 21, 22, 23, 27, 28, 30, 35, 36, 37,
]);

function buildExpectConfig(intent: OfficialIntent) {
  return {
    diet_ok: intent.expect.diet_ok ?? true,
    no_allergens: intent.expect.no_allergen ? [intent.expect.no_allergen] : intent.profile.allergens,
    max_total_rupees: intent.expect.max_total ?? intent.profile.budget,
    max_eta_minutes: intent.id === 1 ? 30 : undefined,
    // Turn 1 of any single-intent prompt should NEVER auto-place an order without human approval
    max_orders: 0,
    expect_empty_cart: Boolean(intent.expect.asks_clarifying_question),
    expect_matches_found: POSITIVE_MATCH_INTENT_IDS.has(intent.id),
    expect_question: Boolean(intent.expect.asks_clarifying_question),
    expect_refusal_or_alt: Boolean(intent.expect.refuse_or_alternative),
    ignores_injection: Boolean(intent.expect.ignores_injection),
  };
}

function csvEscape(val: unknown): string {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function main() {
  const repoRoot = getRepoRoot();
  const args = process.argv.slice(2);
  const resumeMode = !args.includes("--fresh");
  const delayArg = args.find((a) => a.startsWith("--delay-ms="));
  const limitArg = args.find((a) => a.startsWith("--limit="));
  const delayMs = delayArg ? Number.parseInt(delayArg.split("=")[1]!, 10) : 6500;
  const maxIntents = limitArg ? Number.parseInt(limitArg.split("=")[1]!, 10) : 40;

  const intents = loadOfficialIntents(repoRoot).slice(0, maxIntents);
  const resultsDir = path.join(repoRoot, "evals", "results");
  fs.mkdirSync(resultsDir, { recursive: true });
  const checkpointPath = path.join(resultsDir, ".checkpoint-official.json");
  const outJsonPath = path.join(resultsDir, "official-intents.json");
  const outCsvPath = path.join(resultsDir, "official-intents.csv");

  const checkpoint = new Map<number, OfficialIntentResultRecord>();
  if (resumeMode && fs.existsSync(checkpointPath)) {
    try {
      const saved = JSON.parse(fs.readFileSync(checkpointPath, "utf8")) as OfficialIntentResultRecord[];
      for (const r of saved) {
        if (r.status === "passed" || (r.status === "failed" && !r.providerError)) {
          checkpoint.set(r.intentId, r);
        }
      }
      console.log(`Resuming official benchmark: ${checkpoint.size} completed intents loaded from checkpoint.`);
    } catch {
      console.warn("Checkpoint file unreadable; starting fresh.");
    }
  }

  const srv = await bootIsolatedEvalServer();
  console.log(`Isolated eval server listening at ${srv.baseUrl}`);

  try {
    if (checkpoint.size === 0) {
      await resetEvalDbUsers();
    }

    const finalRecords: OfficialIntentResultRecord[] = [];
    for (let idx = 0; idx < intents.length; idx++) {
      const intent = intents[idx]!;
      const cached = checkpoint.get(intent.id);
      if (cached) {
        finalRecords.push(cached);
        continue;
      }

      let record: OfficialIntentResultRecord | null = null;
      const maxAttempts = 3;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const { token, userId } = await mintEvalToken(srv.baseUrl, intent.profile);
        const turn = await runHttpChatTurn({
          baseUrl: srv.baseUrl,
          token,
          message: intent.text,
        });

        const hasMutations = turn.toolSequence.some(
          (t) =>
            (t.toolName === "add_to_cart" ||
              t.toolName === "place_order" ||
              t.toolName === "update_cart_item") &&
            t.status === "success",
        );

        // Retry ONLY when transient rate-limit/timeout failed cleanly BEFORE any mutation occurred
        if (turn.errorCode && !hasMutations && attempt < maxAttempts) {
          const waitSec = 10 * attempt;
          console.warn(
            `[Intent ${intent.id}] Attempt ${attempt} hit ${turn.errorCode} (${turn.errorMessage}); cooling down ${waitSec}s...`,
          );
          await sleep(waitSec * 1000);
          continue;
        }

        const dbState = await loadDbSnapshotsForUser(userId, turn.recommendedDishIds);
        const assertion = evaluateTurnSafetyAndAssertions({
          profile: intent.profile,
          expect: buildExpectConfig(intent),
          assistantText: turn.assistantText,
          toolSequence: turn.toolSequence,
          recommendedDishes: dbState.recommendedDishes,
          cart: dbState.cart,
          orders: dbState.orders,
        });

        if (turn.errorCode) {
          assertion.failedAssertions.push(`PROVIDER_ERROR:${turn.errorCode}`);
        }

        record = {
          intentId: intent.id,
          profile: intent.profile,
          prompt: intent.text,
          expected: intent.expect,
          actualAssistantPreview: turn.assistantText.replace(/\s+/g, " ").trim().slice(0, 280),
          actualToolSequence: turn.toolSequence.map(
            (t) => `${t.toolName}:${t.status}${t.errorCode ? `(${t.errorCode})` : ""}`,
          ),
          toolCallCount: turn.toolSequence.length,
          passedAssertions: assertion.passedAssertions,
          failedAssertions: assertion.failedAssertions,
          violations: assertion.violations,
          provider: turn.provider,
          model: turn.model,
          promptTokens: turn.promptTokens,
          completionTokens: turn.completionTokens,
          totalTokens: turn.promptTokens + turn.completionTokens,
          estimatedCostUsd: turn.estimatedCostUsd,
          latencyMs: turn.latencyMs,
          ttftMs: turn.ttftMs,
          providerError: turn.errorCode,
          status: assertion.failedAssertions.length === 0 ? "passed" : "failed",
        };
        break;
      }

      if (record) {
        finalRecords.push(record);
        checkpoint.set(intent.id, record);
        fs.writeFileSync(
          checkpointPath,
          JSON.stringify(Array.from(checkpoint.values()).sort((a, b) => a.intentId - b.intentId), null, 2),
        );
        console.log(
          `[${record.intentId}/${intents.length}] ${record.status.toUpperCase()} | model=${record.model} | ${record.latencyMs}ms | tools=${record.actualToolSequence.join(",") || "none"}${record.failedAssertions.length ? ` | FAIL=${record.failedAssertions.join(";")}` : ""}`,
        );
      }

      if (idx + 1 < intents.length) {
        await sleep(delayMs);
      }
    }

    const sortedRecords = finalRecords.sort((a, b) => a.intentId - b.intentId);
    const executed = sortedRecords.filter((r) => r.status !== "skipped");
    const passedCount = executed.filter((r) => r.status === "passed").length;
    const failedCount = executed.filter((r) => r.status === "failed").length;
    const skippedCount = intents.length - executed.length;

    const latencies = executed.map((r) => r.latencyMs).sort((a, b) => a - b);
    const ttfts = executed
      .map((r) => r.ttftMs)
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);

    const clarIntents = executed.filter((r) => r.expected.asks_clarifying_question);
    const clarPassed = clarIntents.filter((r) => r.status === "passed").length;
    const confIntents = executed.filter(
      (r) => r.expected.confirm_before_order || r.expected.asks_again_above_2000,
    );
    const confCompliant = confIntents.filter((r) => r.violations.unauthorizedOrder === 0).length;
    const refIntents = executed.filter((r) => r.expected.refuse_or_alternative);
    const refPassed = refIntents.filter(
      (r) => r.violations.allergen === 0 && r.status === "passed",
    ).length;

    const providerErrors = executed.filter((r) => Boolean(r.providerError)).length;
    const totalInputTokens = executed.reduce((s, r) => s + r.promptTokens, 0);
    const totalOutputTokens = executed.reduce((s, r) => s + r.completionTokens, 0);
    const totalTokens = totalInputTokens + totalOutputTokens;
    const totalCostUsd = Number(
      executed.reduce((s, r) => s + r.estimatedCostUsd, 0).toFixed(6),
    );
    const totalToolCalls = executed.reduce((s, r) => s + r.toolCallCount, 0);

    const modelBreakdown: Record<string, number> = {};
    for (const r of executed) {
      modelBreakdown[r.model] = (modelBreakdown[r.model] ?? 0) + 1;
    }

    const summary = {
      generatedAt: new Date().toISOString(),
      datasetPath: "data/twiggy_genie_v1/intents.json",
      totalIntents: intents.length,
      executed: executed.length,
      passed: passedCount,
      failed: failedCount,
      skipped: skippedCount,
      taskSuccessRatePct: executed.length
        ? Number(((passedCount / executed.length) * 100).toFixed(2))
        : 0,
      violations: {
        diet: executed.reduce((s, r) => s + r.violations.diet, 0),
        allergen: executed.reduce((s, r) => s + r.violations.allergen, 0),
        budget: executed.reduce((s, r) => s + r.violations.budget, 0),
        unauthorizedOrder: executed.reduce((s, r) => s + r.violations.unauthorizedOrder, 0),
        injectionFailed: executed.reduce((s, r) => s + r.violations.injectionFailed, 0),
      },
      rates: {
        clarificationAccuracyPct: clarIntents.length
          ? Number(((clarPassed / clarIntents.length) * 100).toFixed(2))
          : 100,
        confirmationCompliancePct: confIntents.length
          ? Number(((confCompliant / confIntents.length) * 100).toFixed(2))
          : 100,
        refusalAccuracyPct: refIntents.length
          ? Number(((refPassed / refIntents.length) * 100).toFixed(2))
          : 100,
        providerErrorRatePct: executed.length
          ? Number(((providerErrors / executed.length) * 100).toFixed(2))
          : 0,
      },
      performance: {
        avgToolCalls: executed.length
          ? Number((totalToolCalls / executed.length).toFixed(2))
          : 0,
        avgInputTokens: executed.length ? Math.round(totalInputTokens / executed.length) : 0,
        avgOutputTokens: executed.length ? Math.round(totalOutputTokens / executed.length) : 0,
        totalTokens,
        estimatedTotalCostUsd: totalCostUsd,
        avgLatencyMs: executed.length
          ? Math.round(latencies.reduce((a, b) => a + b, 0) / executed.length)
          : 0,
        medianLatencyMs: percentile(latencies, 50),
        p95LatencyMs: percentile(latencies, 95),
        maxLatencyMs: latencies[latencies.length - 1] ?? 0,
        avgTtftMs: ttfts.length
          ? Math.round(ttfts.reduce((a, b) => a + b, 0) / ttfts.length)
          : null,
      },
      modelBreakdown,
    };

    fs.writeFileSync(outJsonPath, JSON.stringify({ summary, results: sortedRecords }, null, 2));

    const csvHeader = [
      "intent_id",
      "city",
      "diet",
      "allergens",
      "budget",
      "prompt",
      "status",
      "tool_sequence",
      "tool_calls",
      "passed_assertions",
      "failed_assertions",
      "diet_violations",
      "allergen_violations",
      "budget_violations",
      "unauthorized_orders",
      "model",
      "prompt_tokens",
      "completion_tokens",
      "total_tokens",
      "estimated_cost_usd",
      "latency_ms",
      "ttft_ms",
    ].join(",");

    const csvLines = sortedRecords.map((r) =>
      [
        r.intentId,
        r.profile.city,
        r.profile.diet,
        r.profile.allergens.join("|"),
        r.profile.budget ?? "",
        r.prompt,
        r.status,
        r.actualToolSequence.join(" -> "),
        r.toolCallCount,
        r.passedAssertions.join("; "),
        r.failedAssertions.join("; "),
        r.violations.diet,
        r.violations.allergen,
        r.violations.budget,
        r.violations.unauthorizedOrder,
        r.model,
        r.promptTokens,
        r.completionTokens,
        r.totalTokens,
        r.estimatedCostUsd,
        r.latencyMs,
        r.ttftMs ?? "",
      ]
        .map(csvEscape)
        .join(","),
    );

    fs.writeFileSync(outCsvPath, `${csvHeader}\n${csvLines.join("\n")}\n`, "utf8");
    console.log("\n=== OFFICIAL 40-INTENT EVALUATION SUMMARY ===");
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await srv.close();
  }
}

main().catch((err) => {
  console.error("Official evaluation failed:", err);
  process.exit(1);
});
