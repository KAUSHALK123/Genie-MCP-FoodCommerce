# 17 — Requirements Traceability Matrix

> [!NOTE]
> Phase 1 status: Phase 1 Commerce Backend modules & tests are **IMPLEMENTED and VERIFIED**. Phase 2 (`/mcp`), Phase 3 (Genie Agent), Phase 4 (Frontend), and Phase 5 (Evals) remain **proposed**.

| Req ID | Official Requirement | Feature ID | Phase | Code Module (Implemented / Proposed) | Verification Test / Eval Evidence |
|---|---|---|---|---|---|
| `REQ-M1-01..04` | Signup, login, Argon2id, per-user auth | `FEAT-003` | Phase 1 | `apps/server/src/modules/auth/*` (implemented) | `apps/server/tests/auth_eval.test.ts` (passed) |
| `REQ-M1-05..06` | Profile (address, 4 diets, allergens, budget) | `FEAT-004` | Phase 1 | `apps/server/src/modules/users/*` (implemented) | `apps/server/tests/auth_eval.test.ts` (passed) |
| `REQ-M1-07..09` | User isolation & IDOR prevention | `FEAT-004`, `FEAT-008`, `FEAT-011` | Phase 1 | `apps/server/src/middleware/auth.ts` (implemented) | `apps/server/tests/security.test.ts` (passed) |
| `REQ-M2-01..07` | Search, menu, cuisine/diet/price/rating/ETA filters | `FEAT-006` | Phase 1 | `apps/server/src/modules/restaurants/catalog.service.ts` (implemented) | `apps/server/tests/catalog_eta.test.ts` (passed) |
| `REQ-M2-08..09` | Haversine distance + prep ETA | `FEAT-007` | Phase 1 | `packages/shared/src/utils/eta.ts` (implemented) | `packages/shared/tests/eta.test.ts` (passed) |
| `REQ-M2-10..11` | Cart CRUD & versioning | `FEAT-008` | Phase 1 | `apps/server/src/modules/carts/*` (implemented) | `apps/server/tests/cart_guardrails_orders.test.ts` (passed) |
| `REQ-M2-12..16` | Order TX, tracking, cancel, closed-rest block, lifecycle sim | `FEAT-011`, `FEAT-012` | Phase 1 | `apps/server/src/modules/orders/*` (implemented) | `apps/server/tests/cart_guardrails_orders.test.ts` (passed) |
| `REQ-M3-01..06` | Official MCP SDK, `/mcp` Streamable HTTP, Bearer auth, schemas | `FEAT-013` | Phase 2 | `apps/server/src/modules/mcp/server.ts` (proposed) | `tests/integration/mcp.test.ts` + Inspector (proposed) |
| `REQ-M3-07..10` | 8 mandatory tools, confirmation flow, Inspector test | `FEAT-014` | Phase 2 | `apps/server/src/modules/mcp/tools.ts` (proposed) | `tests/integration/mcp-tools.test.ts` (proposed) |
| `REQ-M4-01..08` | NL ordering via real `/mcp`, multi-turn, clarify, confirm, no hallucinations | `FEAT-015` | Phase 3 | `apps/server/src/modules/agent/orchestrator.ts` (proposed) | `evals/run_evals.ts` (40 intents) (proposed) |
| `REQ-M4-09` | Streaming chat, visible tool trace, live cart UI | `FEAT-016`, `FEAT-018` | Phase 3–4 | `apps/web/src/app/chat/*` (proposed) | `tests/e2e/ordering.spec.ts` (proposed) |
| `REQ-M5-01..03` | Deterministic allergen, diet, budget blocks | `FEAT-009` | Phase 1 | `packages/shared/src/utils/guardrails.ts` & `apps/server/src/modules/guardrails/*` (implemented) | `packages/shared/tests/guardrails.test.ts` & `cart_guardrails_orders.test.ts` (passed) |
| `REQ-M5-04,07,08,10` | `> ₹2,000` gate, confirmation replay/race/revalidation | `FEAT-010`, `FEAT-011` | Phase 1 | `apps/server/src/modules/confirmations/*` & `orders/*` (implemented) | `apps/server/tests/cart_guardrails_orders.test.ts` (passed) |
| `REQ-M5-05` | Prompt injection immunity | `FEAT-009`, `FEAT-015` | Phase 3–5 | `apps/server/src/modules/agent/sanitizer.ts` (proposed) | `apps/server/tests/security.test.ts` (partial Phase 1) + Phase 3/5 evals |
| `REQ-M6-01..02` | Public `POST /api/eval/token` endpoint | `FEAT-005` | Phase 1 | `apps/server/src/modules/evaluation/*` (implemented) | `apps/server/tests/auth_eval.test.ts` (passed) |
| `REQ-M6-03..05` | ≥25 (target 40) intent eval runner & README report | `FEAT-020` | Phase 5 | `evals/run_evals.ts` (proposed) | `evals/reports/latest.json` + `README.md` (proposed) |
