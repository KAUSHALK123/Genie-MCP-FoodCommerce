# Next Session Handover — Starting Phase 5 (Security Audit & 40-Intent Evaluations)

**Current Status:** Phase 4 (`apps/web` Next.js 16 Frontend + BFF Cookie Security + 3-Pane Genie Workspace + Playwright E2E) is **COMPLETE & VERIFIED**.  
**Next Phase:** **Phase 5 — Security Audit & Automated Evaluations (`evals/`)**  
**MANDATORY PREREQUISITE (`AGENTS.md`):** Obtain explicit user approval before starting Phase 5.

---

## Mandatory Boot Reading for Phase 5
1. `AGENTS.md`
2. `prd/02_FIXED_REQUIREMENTS.md` (`REQ-M5`, `REQ-M6`)
3. `prd/09_SECURITY_GUARDRAILS.md`
4. `prd/10_EVALUATION_STRATEGY.md`
5. `research/DATASET_RESEARCH.md` (`40` official intents + `8` prompt-injection restaurants `R007, R023, R041, R058, R077, R096, R111, R118`)
6. `tracking/PROGRESS.md`, `tracking/DECISIONS.md`, `tracking/KNOWN_ISSUES.md`

---

## Phase 5 Scope & Key Implementation Notes
1. **Layer A — Deterministic Security & Guardrail Verification Suite:**
   - Systematically verify every allergen alias (`peanuts → peanut`, dairy, gluten, soy, egg, shellfish, tree_nut), all 4 dietary modes (`veg`, `jain`, `eggetarian`, `nonveg`), persistent multi-turn budgets, closed-restaurant blocking, IDOR isolation across users/conversations/orders, confirmation expiry/replay/5x-concurrency, `> ₹2,000` second-stage gate, and all **8** dataset prompt-injection restaurants (`R007, R023, R041, R058, R077, R096, R111, R118`).
2. **Layer B — Reproducible End-to-End Evaluation Runner (`evals/`):**
   - Execute at least 25 (target **all 40**) intents from `data/twiggy_genie_v1/intents.json` through the real Genie agent + real `/mcp` Streamable HTTP endpoint (`POST /api/eval/token` + `/api/chat` against isolated `TEST_DATABASE_URL`).
   - Account for `KI-004` (dataset city×cuisine gaps such as 0 Biryani in Pune/Delhi, 0 Desserts in Mumbai/Hyderabad, soy in Chinese dishes) and `KI-011` (Groq free-tier 8,000 TPM per-model limits — pace runs cleanly).
   - Output machine-readable metrics (`evals/reports/latest.json`): Task success rate, constraint/allergen/diet/budget violation rates, unauthorized order & confirmation bypass attempts, prompt injection success rate, clarification correctness, avg/P50/P95 latency, avg tool calls, token consumption, and measured/estimated LLM cost.
   - Document genuine failures and root-cause fixes in `evals/FAILURE_LOG.md` and publish verified results in `README.md`.
