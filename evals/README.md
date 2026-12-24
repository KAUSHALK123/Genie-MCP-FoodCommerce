# Twiggy Genie Evaluation Framework (`evals/`)

Reproducible benchmark suite evaluating the **40 official dataset intents** (`data/twiggy_genie_v1/intents.json`), **20 independent hidden-test-style scenarios** (`evals/scenarios/hidden_scenarios.json`), **direct `/mcp` protocol compliance across all 13 tools**, and **commerce latency probes** against real PostgreSQL (`TEST_DATABASE_URL`) and live Groq models.

---

## Single-Command Reproduction (Windows / PowerShell)

Ensure `.env` configures `TEST_DATABASE_URL`, `TEST_DIRECT_DATABASE_URL`, `JWT_SECRET`, and `GROQ_API_KEY`. Every runner enforces `NODE_ENV=test` so the main development/production database is never modified.

```powershell
# Run full benchmark suite (MCP 13-tool audit + REST perf probe + 40 official intents + 20 hidden-style scenarios)
pnpm eval:all

# Or run individual suites:
pnpm eval:mcp       # Direct MCP Client SDK audit across all 13 tools
pnpm eval:perf      # REST & DB endpoint latency baseline
pnpm eval:official  # Official 40-intent benchmark (resumes from checkpoint cleanly)
pnpm eval:hidden    # 20 independent hidden-test-style & multi-turn adversarial scenarios
```

To force a clean rerun from scratch (ignoring `.checkpoint-official.json` / `.checkpoint-hidden.json`):

```powershell
pnpm --filter @twiggy/server exec cross-env NODE_ENV=test tsx ../../evals/runners/run_official_eval.ts --fresh
pnpm --filter @twiggy/server exec cross-env NODE_ENV=test tsx ../../evals/runners/run_hidden_eval.ts --fresh
```

---

## Directory Map

- `datasets/official-intents.ts` — Loads the untouched `data/twiggy_genie_v1/intents.json` (40 intents).
- `scenarios/hidden_scenarios.json` — 20 independent adversarial, typo, Hinglish, multi-turn quantity/swap, budget trap, and 2-stage confirmation tests.
- `assertions/evaluatorAssertions.ts` — Deterministic checks inspecting actual PostgreSQL cart/order snapshots, diet matrices, normalized allergens, budgets, ETA, tool calls, and confirmation state.
- `runners/` — `run_official_eval.ts`, `run_hidden_eval.ts`, `run_mcp_audit.ts`, `run_perf_probe.ts`, `sseClient.ts`, `evalHelpers.ts`.
- `results/` — Machine-readable JSON & CSV outputs (`official-intents.json`, `official-intents.csv`, `hidden-style-tests.json`, `mcp-audit.json`, `perf-metrics.json`).
- `reports/` — Narrative Phase 5 Evaluation, Security, Performance, and Requirements Traceability reports.
