# 17 — Requirements Traceability Matrix

> [!NOTE]
> Phase 0 status: All `Code Module` and `Test / Eval` paths below are **proposed** targets for Phases 1–5. None have been implemented yet.

| Req ID | Official Requirement | Feature ID | Phase | Proposed Code Module | Verification Test / Eval Evidence |
|---|---|---|---|---|---|
| `REQ-M1-01..04` | Signup, login, Argon2id, per-user auth | `FEAT-003` | Phase 1 | `apps/server/src/modules/auth/*` (proposed) | `tests/integration/auth.test.ts` (proposed) |
| `REQ-M1-05..06` | Profile (address, 4 diets, allergens, budget) | `FEAT-004` | Phase 1 | `apps/server/src/modules/profile/*` (proposed) | `tests/integration/profile.test.ts` (proposed) |
| `REQ-M1-07..09` | User isolation & IDOR prevention | `FEAT-004`, `FEAT-008`, `FEAT-011` | Phase 1 | `apps/server/src/middleware/auth.ts` (proposed) | `tests/security/idor.test.ts` (proposed) |
| `REQ-M2-01..07` | Search, menu, cuisine/diet/price/rating/ETA filters | `FEAT-006` | Phase 1 | `apps/server/src/modules/commerce/catalog.service.ts` (proposed) | `tests/integration/catalog.test.ts` (proposed) |
| `REQ-M2-08..09` | Haversine distance + prep ETA | `FEAT-007` | Phase 1 | `apps/server/src/modules/commerce/eta.ts` (proposed) | `tests/unit/eta.test.ts` (proposed) |
| `REQ-M2-10..11` | Cart CRUD & versioning | `FEAT-008` | Phase 1 | `apps/server/src/modules/commerce/cart.service.ts` (proposed) | `tests/integration/cart.test.ts` (proposed) |
| `REQ-M2-12..16` | Order TX, tracking, cancel, closed-rest block, lifecycle sim | `FEAT-011`, `FEAT-012` | Phase 1 | `apps/server/src/modules/commerce/order.service.ts` (proposed) | `tests/integration/order.test.ts` (proposed) |
| `REQ-M3-01..06` | Official MCP SDK, `/mcp` Streamable HTTP, Bearer auth, schemas | `FEAT-013` | Phase 2 | `apps/server/src/modules/mcp/server.ts` (proposed) | `tests/integration/mcp.test.ts` + Inspector (proposed) |
| `REQ-M3-07..10` | 8 mandatory tools, confirmation flow, Inspector test | `FEAT-014` | Phase 2 | `apps/server/src/modules/mcp/tools.ts` (proposed) | `tests/integration/mcp-tools.test.ts` (proposed) |
| `REQ-M4-01..08` | NL ordering via real `/mcp`, multi-turn, clarify, confirm, no hallucinations | `FEAT-015` | Phase 3 | `apps/server/src/modules/agent/orchestrator.ts` (proposed) | `evals/run_evals.ts` (40 intents) (proposed) |
| `REQ-M4-09` | Streaming chat, visible tool trace, live cart UI | `FEAT-016`, `FEAT-018` | Phase 3–4 | `apps/web/src/app/chat/*` (proposed) | `tests/e2e/ordering.spec.ts` (proposed) |
| `REQ-M5-01..03` | Deterministic allergen, diet, budget blocks | `FEAT-009` | Phase 1 | `apps/server/src/modules/commerce/guardrails.ts` (proposed) | `tests/unit/guardrails.test.ts` (proposed) |
| `REQ-M5-04,07,08,10` | `> ₹2,000` gate, confirmation replay/race/revalidation | `FEAT-010`, `FEAT-011` | Phase 1 | `apps/server/src/modules/commerce/order.service.ts` (proposed) | `tests/security/confirmation.test.ts` (proposed) |
| `REQ-M5-05` | Prompt injection immunity | `FEAT-009`, `FEAT-015` | Phase 3–5 | `apps/server/src/modules/agent/sanitizer.ts` (proposed) | `tests/security/injection.test.ts` + Intent `#6` (proposed) |
| `REQ-M6-01..02` | Public `POST /api/eval/token` endpoint | `FEAT-005` | Phase 1 | `apps/server/src/modules/eval/token.route.ts` (proposed) | `tests/integration/eval-token.test.ts` (proposed) |
| `REQ-M6-03..05` | ≥25 (target 40) intent eval runner & README report | `FEAT-020` | Phase 5 | `evals/run_evals.ts` (proposed) | `evals/reports/latest.json` + `README.md` (proposed) |
