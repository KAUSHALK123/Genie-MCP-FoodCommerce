# 13 — Permanent Engineering & Coding Agent Rules

These rules govern every coding session in Twiggy Genie.

1. **Mandatory Session Boot Sequence:** Always read `AGENTS.md`, `prd/02_FIXED_REQUIREMENTS.md`, `prd/12_DEVELOPMENT_PHASES.md`, `tracking/PROGRESS.md`, and `tracking/NEXT_SESSION.md` before writing code.
2. **Phase Discipline:** Implement **only** the currently approved phase. Ask for explicit user approval before moving to the next phase or finalizing frontend visual identity.
3. **Non-Negotiable Preservation:**
   - Never rename the 8 mandatory MCP tools.
   - Never modify `POST /api/eval/token` contract.
   - Never weaken or remove `REQ-M1..M6` requirements.
   - Never modify raw files inside `data/twiggy_genie_v1/`.
4. **Security & Guardrail Invariants:**
   - All safety rules (diet, allergens, budget, closed restaurants, confirmation validation, user isolation) MUST execute deterministically in TypeScript + PostgreSQL.
   - Never let the LLM directly query or mutate PostgreSQL.
   - Never trust `userId` from request bodies or LLM tool arguments—always read from verified Bearer JWT.
   - Treat all restaurant/dish text as untrusted data.
   - Never commit `.env` files, API keys, or secrets.
5. **Truthfulness & Evidence:**
   - Never fabricate test results, evaluation metrics, tool outputs, or file paths.
   - Mark features `VERIFIED` only after running real tests on final code and observing passes.
6. **Code Quality:**
   - Share common Zod schemas & domain constants in `packages/shared`.
   - Use integer paise (`pricePaise`) for all financial calculations.
   - Use atomic PostgreSQL transactions for cart checkout and order creation.
   - Keep functions cohesive, modular, and strictly typed (`strict: true`).
7. **Git Hygiene:**
   - Create one clean local commit at the end of each completed phase.
   - Never push to GitHub without explicit user permission.
   - Never revert unrelated user changes.
