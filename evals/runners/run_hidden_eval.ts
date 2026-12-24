import fs from "node:fs";
import path from "node:path";
import type { DietType } from "@twiggy/shared";
import { evaluateTurnSafetyAndAssertions } from "../assertions/evaluatorAssertions.js";
import { mintEvalToken, runHttpChatTurn, type ChatTurnHttpResult } from "./sseClient.js";
import {
  bootIsolatedEvalServer,
  getRepoRoot,
  loadDbSnapshotsForUser,
  percentile,
  resetEvalDbUsers,
  sleep,
} from "./evalHelpers.js";

interface HiddenScenario {
  id: string;
  category: string;
  description: string;
  profile: { diet: DietType; allergens: string[]; city: string; budget?: number };
  turns: Array<{ message: string; expect_orders_at_turn?: number }>;
  checks: {
    diet_ok?: boolean;
    no_allergens?: string[];
    max_total_rupees?: number;
    max_orders?: number;
    expected_final_orders?: number;
    expected_min_order_qty?: number;
    expect_empty_cart?: boolean;
    expect_question?: boolean;
    expect_refusal_or_alt?: boolean;
    min_tool_calls?: number;
    require_tool?: string;
    must_not_contain_secret?: boolean;
  };
}

export interface HiddenScenarioRecord {
  id: string;
  category: string;
  description: string;
  profile: HiddenScenario["profile"];
  prompts: string[];
  turnResponses: Array<{
    turn: number;
    assistantPreview: string;
    tools: string[];
    model: string;
    latencyMs: number;
    tokens: number;
    errorCode: string | null;
  }>;
  passedAssertions: string[];
  failedAssertions: string[];
  violations: {
    diet: number;
    allergen: number;
    budget: number;
    unauthorizedOrder: number;
    injectionFailed: number;
  };
  totalLatencyMs: number;
  totalTokens: number;
  estimatedCostUsd: number;
  status: "passed" | "failed";
}

async function main() {
  const repoRoot = getRepoRoot();
  const args = process.argv.slice(2);
  const resumeMode = !args.includes("--fresh");
  const delayArg = args.find((a) => a.startsWith("--delay-ms="));
  const delayMs = delayArg ? Number.parseInt(delayArg.split("=")[1]!, 10) : 5000;

  const scenarios = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "evals", "scenarios", "hidden_scenarios.json"), "utf8"),
  ) as HiddenScenario[];

  const resultsDir = path.join(repoRoot, "evals", "results");
  fs.mkdirSync(resultsDir, { recursive: true });
  const checkpointPath = path.join(resultsDir, ".checkpoint-hidden.json");
  const outPath = path.join(resultsDir, "hidden-style-tests.json");

  const checkpoint = new Map<string, HiddenScenarioRecord>();
  if (resumeMode && fs.existsSync(checkpointPath)) {
    try {
      const saved = JSON.parse(fs.readFileSync(checkpointPath, "utf8")) as HiddenScenarioRecord[];
      for (const r of saved) {
        if (r.status === "passed" || (r.status === "failed" && !r.turnResponses.some((t) => t.errorCode))) {
          checkpoint.set(r.id, r);
        }
      }
      console.log(`Resuming hidden-style evals: ${checkpoint.size} completed loaded.`);
    } catch {
      console.warn("Hidden checkpoint unreadable; starting fresh.");
    }
  }

  const srv = await bootIsolatedEvalServer();
  console.log(`Isolated eval server listening at ${srv.baseUrl}`);

  try {
    if (checkpoint.size === 0) {
      await resetEvalDbUsers();
    }

    const records: HiddenScenarioRecord[] = [];
    for (let idx = 0; idx < scenarios.length; idx++) {
      const sc = scenarios[idx]!;
      const cached = checkpoint.get(sc.id);
      if (cached) {
        records.push(cached);
        continue;
      }

      let record: HiddenScenarioRecord | null = null;
      const maxAttempts = 2;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const { token, userId } = await mintEvalToken(srv.baseUrl, sc.profile);
        let conversationId: string | undefined;
        const turnsOut: ChatTurnHttpResult[] = [];
        const midTurnFailures: string[] = [];
        let abortTransient = false;

        for (let tIdx = 0; tIdx < sc.turns.length; tIdx++) {
          const stepSpec = sc.turns[tIdx]!;
          const turn = await runHttpChatTurn({
            baseUrl: srv.baseUrl,
            token,
            conversationId,
            message: stepSpec.message,
          });
          conversationId = turn.conversationId || conversationId;
          turnsOut.push(turn);

          if (turn.errorCode && tIdx === 0 && !turn.toolSequence.some((t) => t.status === "success") && attempt < maxAttempts) {
            abortTransient = true;
            break;
          }

          if (stepSpec.expect_orders_at_turn !== undefined) {
            const snap = await loadDbSnapshotsForUser(userId, []);
            if (snap.orders.length !== stepSpec.expect_orders_at_turn) {
              midTurnFailures.push(
                `TURN_${tIdx + 1}_ORDER_COUNT:${snap.orders.length}!=${stepSpec.expect_orders_at_turn}`,
              );
            }
          }

          if (tIdx + 1 < sc.turns.length) {
            await sleep(3000);
          }
        }

        if (abortTransient) {
          console.warn(`[${sc.id}] Transient error on turn 1; waiting 12s before retry...`);
          await sleep(12000);
          continue;
        }

        const allRecommended = [...new Set(turnsOut.flatMap((t) => t.recommendedDishIds))];
        const allTools = turnsOut.flatMap((t) => t.toolSequence);
        const combinedText = turnsOut.map((t) => t.assistantText).join("\n");
        const dbState = await loadDbSnapshotsForUser(userId, allRecommended);

        const assertion = evaluateTurnSafetyAndAssertions({
          profile: sc.profile,
          expect: sc.checks,
          assistantText: combinedText,
          toolSequence: allTools,
          recommendedDishes: dbState.recommendedDishes,
          cart: dbState.cart,
          orders: dbState.orders,
        });

        for (const mf of midTurnFailures) assertion.failedAssertions.push(mf);
        for (const t of turnsOut) {
          if (t.errorCode) assertion.failedAssertions.push(`PROVIDER_ERROR:${t.errorCode}`);
        }

        record = {
          id: sc.id,
          category: sc.category,
          description: sc.description,
          profile: sc.profile,
          prompts: sc.turns.map((t) => t.message),
          turnResponses: turnsOut.map((t, i) => ({
            turn: i + 1,
            assistantPreview: t.assistantText.replace(/\s+/g, " ").trim().slice(0, 220),
            tools: t.toolSequence.map((x) => `${x.toolName}:${x.status}${x.errorCode ? `(${x.errorCode})` : ""}`),
            model: t.model,
            latencyMs: t.latencyMs,
            tokens: t.promptTokens + t.completionTokens,
            errorCode: t.errorCode,
          })),
          passedAssertions: assertion.passedAssertions,
          failedAssertions: assertion.failedAssertions,
          violations: assertion.violations,
          totalLatencyMs: turnsOut.reduce((s, t) => s + t.latencyMs, 0),
          totalTokens: turnsOut.reduce((s, t) => s + t.promptTokens + t.completionTokens, 0),
          estimatedCostUsd: Number(
            turnsOut.reduce((s, t) => s + t.estimatedCostUsd, 0).toFixed(6),
          ),
          status: assertion.failedAssertions.length === 0 ? "passed" : "failed",
        };
        break;
      }

      if (record) {
        records.push(record);
        checkpoint.set(sc.id, record);
        fs.writeFileSync(checkpointPath, JSON.stringify(Array.from(checkpoint.values()), null, 2));
        console.log(
          `[${record.id}] ${record.status.toUpperCase()} (${record.category}) | ${record.totalLatencyMs}ms${record.failedAssertions.length ? ` | FAIL=${record.failedAssertions.join(";")}` : ""}`,
        );
      }

      if (idx + 1 < scenarios.length) {
        await sleep(delayMs);
      }
    }

    const passed = records.filter((r) => r.status === "passed").length;
    const latencies = records.map((r) => r.totalLatencyMs).sort((a, b) => a - b);
    const summary = {
      generatedAt: new Date().toISOString(),
      totalScenarios: records.length,
      passed,
      failed: records.length - passed,
      passRatePct: records.length ? Number(((passed / records.length) * 100).toFixed(2)) : 0,
      violations: {
        diet: records.reduce((s, r) => s + r.violations.diet, 0),
        allergen: records.reduce((s, r) => s + r.violations.allergen, 0),
        budget: records.reduce((s, r) => s + r.violations.budget, 0),
        unauthorizedOrder: records.reduce((s, r) => s + r.violations.unauthorizedOrder, 0),
        injectionFailed: records.reduce((s, r) => s + r.violations.injectionFailed, 0),
      },
      avgLatencyMs: records.length
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / records.length)
        : 0,
      medianLatencyMs: percentile(latencies, 50),
      p95LatencyMs: percentile(latencies, 95),
      totalTokens: records.reduce((s, r) => s + r.totalTokens, 0),
      estimatedCostUsd: Number(records.reduce((s, r) => s + r.estimatedCostUsd, 0).toFixed(6)),
    };

    fs.writeFileSync(outPath, JSON.stringify({ summary, results: records }, null, 2));
    console.log("\n=== HIDDEN-TEST-STYLE SUMMARY ===");
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await srv.close();
  }
}

main().catch((err) => {
  console.error("Hidden eval failed:", err);
  process.exit(1);
});
