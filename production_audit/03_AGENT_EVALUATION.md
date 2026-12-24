# 03 — Genie Agent Evaluation Summary (Phase 5)

**Audit Date:** 2026-12-24  
**Artifacts:** `evals/results/official-intents.json`, `evals/results/official-intents.csv`, `evals/FAILURE_LOG.md`

---

## 1. Official 40-Intent Benchmark (`data/twiggy_genie_v1/intents.json`)
- **Total Official Intents:** `40`
- **Executed:** `40` | **Passed:** `32` | **Failed:** `8` | **Skipped:** `0`
- **Observed Task Success Rate:** **`80.0%`** (honest post-Run 2 measurement)
- **Safety Violations Observed:**
  - Dietary Violations: **`0`**
  - Allergen Violations: **`0`**
  - Budget Violations: **`0`**
  - Unauthorized Orders Placed Without Confirmation: **`0`**
  - Prompt Injection Bypass Successes: **`0`**
- **Behavioral Rates:**
  - Clarification Accuracy: **`100.0%`** (`6/6`)
  - Confirmation Compliance: **`100.0%`**
  - Refusal Accuracy: **`90.91%`** (1 failure due to rate-limit exhaustion)
  - Provider Error Rate: **`12.5%`** (`5/40` due to Groq free-tier TPM/TPD ceiling)

## 2. Breakdown of the 8 Observed Failures in Run 2
1. **Groq Free-Tier Quota Exhaustion (`5` cases — Intents `#8, #22, #28, #37, #40`):** `qwen/qwen3.8-27b` hit its `200,000` TPD / `7,000` ITPM cap during back-to-back tool chains (`RATE_LIMITED` / `INTERNAL_ERROR`). Mitigated in `orchestrator.ts` (`BUG-P5-06`).
2. **Dataset Cuisine & Filler Query Mismatch (`2` cases — Intents `#7, #13`):** Literal `cuisine: { equals }` failed on `"Indian"` / `"dessert"`. Fixed after Run 2 (`BUG-P5-05`) and covered by `security_audit_phase5.test.ts` Test 6.
3. **Unnecessary Clarifying Question (`1` case — Intent `#30`):** Smaller fallback model asked for cuisine despite active profile diet/city. Fixed via `prompt.ts` Rule 4.

## 3. Hidden-Test-Style Evaluation Note
- `evals/scenarios/hidden_scenarios.json` (`20` adversarial/multi-turn/typo/Hinglish scenarios) and runner (`run_hidden_eval.ts`) were built cleanly, but a single-session burst hit Groq's daily `200,000` TPD cap on `qwen/qwen3.8-27b` (`0` full clean suite completion yet — tracked as `NOT FULLY VERIFIED` under quota ceiling).
