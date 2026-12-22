# AGENTS.md — Coding Agent Permanent Instructions for Twiggy Genie

Read this file at the start of **every** development session.

---

## 1. Mandatory Pre-Session Boot Checklist
Before modifying any code or running build commands:
1. Read `AGENTS.md` (this file).
2. Read `prd/02_FIXED_REQUIREMENTS.md`.
3. Read `prd/12_DEVELOPMENT_PHASES.md`.
4. Read `tracking/PROGRESS.md`.
5. Read `tracking/NEXT_SESSION.md`.
6. Read the relevant architecture, DB, API, MCP, agent, or security PRD for the active phase.
7. Inspect the existing codebase and `git status`.
8. Identify the active phase and its exit gate / acceptance criteria.
9. Implement **only** the explicitly user-approved phase.

---

## 2. Non-Negotiable Rules
- Preserve all working functionality across phases.
- **Never** remove, weaken, or rename any `REQ-M1..M6` requirement.
- **Never** rename the 8 mandatory MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Never** alter the `POST /api/eval/token` evaluator contract.
- **Never** modify original files inside `data/twiggy_genie_v1/`.
- **Never** fabricate tool outputs, test results, evaluation metrics, or unverified stats.
- **Never** present mocked or hardcoded behavior as real end-to-end functionality.
- **Never** expose secrets or commit `.env` files with credentials.
- **Never** bypass deterministic guardrails or rely on LLM prompts as the sole security mechanism.
- **Never** let the LLM query or mutate PostgreSQL directly.
- **Never** silently change the approved tech stack or architecture without recording an ADR in `tracking/DECISIONS.md`.
- Keep dependencies minimal, code modular, inputs Zod-validated, and financial math in exact integer paise.
- Prioritize mandatory P0 features over P2/P3 bonus features.
- Ask for explicit user approval before starting a new phase or finalizing the frontend visual identity.

---

## 3. Mandatory End-of-Phase Checklist
1. Run all relevant unit, integration, security, and/or E2E tests.
2. Report exact observed test results (never extrapolate).
3. Update PRD documents if approved decisions changed.
4. Update `tracking/PROGRESS.md`, `tracking/SESSION_LOG.md`, `tracking/KNOWN_ISSUES.md`, `tracking/INTERVIEW_PREP.md`, and `tracking/NEXT_SESSION.md`.
5. Review `git status` and `git diff`.
6. Create a clean local Git commit and report the commit hash.
7. **Stop and wait for explicit user approval.** Never push to GitHub unless explicitly requested. Never revert unrelated user changes.
