# 17 — Requirements Traceability & Test Coverage Matrix

> [!NOTE]
> Phase 4 status: Phases 1, 2, 3, & 4 (`REQ-M1`, `REQ-M2`, `REQ-M3`, `REQ-M4` backend + Next.js Web UI, `REQ-M5`, and `REQ-M6-01..02`) are **IMPLEMENTED and VERIFIED**. Phase 5 (`REQ-M6-03..05` 40-intent benchmark & Layer A security harness) remains **pending**.

## 1. Module & Test Traceability Matrix

| Req ID | Official Requirement | Feature ID | Phase | Code Module | Verification Test / Eval Evidence |
|---|---|---|---|---|---|
| `REQ-M1-01..04` | Signup, login, Argon2id, per-user auth | `FEAT-003` | Phase 1 | `apps/server/src/modules/auth/*`, `src/middleware/auth.ts` | `apps/server/tests/auth_eval.test.ts` (Tests 1–2) |
| `REQ-M1-05..06` | Profile (address, 4 diets, allergens, budget) | `FEAT-004` | Phase 1 | `apps/server/src/modules/users/*` | `apps/server/tests/auth_eval.test.ts` (Tests 3–4) |
| `REQ-M1-07..09` | User isolation & IDOR prevention | `FEAT-004`, `FEAT-008`, `FEAT-011` | Phase 1–2 | `apps/server/src/middleware/auth.ts`, `src/mcp/auth.ts` | `security.test.ts` (Tests 1–2), `mcp.test.ts` (Tests 1, 4) |
| `REQ-M2-01..07` | Search, menu, cuisine/diet/price/rating/ETA filters | `FEAT-006` | Phase 1 | `apps/server/src/modules/restaurants/catalog.service.ts` | `catalog_eta.test.ts` (Tests 1–4), `mcp.test.ts` (Test 3) |
| `REQ-M2-08..09` | Haversine distance + prep ETA | `FEAT-007` | Phase 1 | `packages/shared/src/utils/eta.ts` | `packages/shared/tests/eta.test.ts` (Tests 1–5) |
| `REQ-M2-10..11` | Cart CRUD & versioning | `FEAT-008` | Phase 1 | `apps/server/src/modules/carts/*` | `cart_guardrails_orders.test.ts`, `mcp.test.ts` (Test 3) |
| `REQ-M2-12..16` | Order TX, tracking, cancel, closed-rest block, lifecycle sim | `FEAT-011`, `FEAT-012` | Phase 1 | `apps/server/src/modules/orders/*` | `cart_guardrails_orders.test.ts` (Tests 1–5), `mcp.test.ts` (Test 3) |
| `REQ-M3-01..06` | Official MCP SDK, `/mcp` Streamable HTTP, Bearer auth, schemas | `FEAT-013` | Phase 2 | `apps/server/src/mcp/{transport,server,auth,errors,schemas}.ts` | `mcp.test.ts` (Tests 1–2), Inspector CLI |
| `REQ-M3-07..10` | 8 mandatory + 5 supporting tools, confirmation flow, Inspector CLI | `FEAT-014` | Phase 2 | `apps/server/src/mcp/tools.ts` | `mcp.test.ts` (Tests 2–5), `smoke.phase2.ts`, Inspector CLI |
| `REQ-M4-01..08` | NL ordering via real `/mcp`, multi-turn, clarify, confirm, no hallucinations | `FEAT-015` | Phase 3 | `apps/server/src/modules/agent/*` | `agent.test.ts` (7 tests) + `live.groq.ts` (15/15 live scenarios) |
| `REQ-M4-09` | Streaming chat UI, visible tool trace, recommendations, cart sync, BFF auth | `FEAT-016`, `FEAT-017`, `FEAT-018`, `FEAT-101..104` | Phase 3–4 | `apps/server/src/modules/agent/chat.routes.ts`, `apps/web/src/{app,components,contexts}/*` | `agent.test.ts` + `live.groq.ts` + Playwright `apps/web/tests/e2e/{commerce-and-ui,live-groq-chat}.spec.ts` (`4/4` passed) |
| `REQ-M5-01..03` | Deterministic allergen, diet, budget blocks | `FEAT-009` | Phase 1–2 | `packages/shared/src/utils/guardrails.ts`, `src/modules/guardrails/*` | `guardrails.test.ts`, `cart_guardrails_orders.test.ts`, `mcp.test.ts` |
| `REQ-M5-04,07,08,10` | `> ₹2,000` gate, confirmation replay/race/revalidation | `FEAT-010`, `FEAT-011` | Phase 1–2 | `confirmations/confirmation.service.ts`, `orders/order.service.ts` | `cart_guardrails_orders.test.ts`, `mcp.test.ts` (Tests 3–4) |
| `REQ-M5-05` | Prompt injection backend protections (full LLM eval in Phase 3/5) | `FEAT-009`, `FEAT-015` | Phase 1–5 | `mcp/tools.ts` (`description_untrusted`), `orders/order.service.ts` | `security.test.ts` (Test 3), `mcp.test.ts` (Test 5) + Phase 3/5 LLM evals |
| `REQ-M6-01..02` | Public `POST /api/eval/token` endpoint | `FEAT-005` | Phase 1 | `apps/server/src/modules/evaluation/*` | `auth_eval.test.ts` (Test 3), `smoke.phase2.ts`, Inspector CLI |
| `REQ-M6-03..05` | ≥25 (target 40) intent eval runner & README report | `FEAT-020` | Phase 5 | `evals/runners/*` | `evals/results/official-intents.json` (`40/40` run, `32/40` passed, `0` violations) + `README.md` |
| `BONUS-VOICE` | Voice STT/TTS with editable review & sanitized speech | `FEAT-204` | Phase 6 | `modules/voice/voice.routes.ts`, `components/VoiceControls.tsx` | `voice_hinglish.test.ts` + `phase6-bonuses.spec.ts` (mocked Web Speech UI verified) |
| `BONUS-HINGLISH` | Hinglish & Devanagari NLU + conditional safety | `FEAT-203` | Phase 6 | `modules/agent/{prompt,consent,orchestrator}.ts` | `voice_hinglish.test.ts` + `live.hinglish.ts` (Turn 1 live Groq verified) |
| `BONUS-GROUP` | Collaborative Group Ordering + SSE sync + Host checkout | `FEAT-206` | Phase 6 | `modules/groups/*`, `apps/web/src/app/groups/*` | `groups.test.ts` (2/2) + `phase6-bonuses.spec.ts` (2-browser SSE E2E verified) |
| `BONUS-CONTEXT` | Time-of-day + Open-Meteo cached recommendations | `FEAT-205,207` | Phase 6 | `modules/context/*`, `components/GenieWorkspace.tsx` | `context_playground.test.ts` (3/3) + `phase6-bonuses.spec.ts` |
| `BONUS-DEV` | Interactive `/mcp` Playground + Filtered Eval Dashboard | `FEAT-301,302` | Phase 6 | `apps/web/src/app/{api/mcp-execute,api/eval-report,mcp-docs}` | `context_playground.test.ts` + `phase6-bonuses.spec.ts` |

---

## 2. Detailed Phase 2 Requirement-to-Test Coverage Matrix (`REQ-M3` & `REQ-M5`)

| Requirement / Risk | Exact Automated Test Case(s) |
|---|---|
| Streamable HTTP `/mcp` auth & Origin DNS-rebinding guard | `mcp.test.ts`: *"enforces Bearer token auth, Origin validation, and stateless HTTP method rules on /mcp"* (tests missing token `401`, invalid token `401`, disallowed Origin `403`, `GET /mcp` `405`, revoked login token rejection) |
| Initialization, capability negotiation, all 13 tool schemas (`inputSchema` + `outputSchema`), invalid/unknown tool errors | `mcp.test.ts`: *"initializes, negotiates capabilities, discovers all 13 tools with input/output schemas, and rejects invalid/unknown tools"* + `Inspector CLI` (`tools/list`) |
| All 8 mandatory + 5 supporting tools + strict `outputSchema` validation on every success payload | `mcp.test.ts`: *"executes all 13 tools end-to-end via official MCP client (with outputSchema validation active)..."* (covers populated & empty `view_cart`, pre- & post-cancel `track_order`, all 13 tools) |
| Allergen, diet (`veg`, `jain`, `eggetarian`), and closed-restaurant blocks over MCP | `mcp.test.ts` Tests 3–4 + `cart_guardrails_orders.test.ts` Tests 1, 3–4 (`D0010` peanut, `D0002` nonveg, `D0001` non-Jain, `R013` closed) |
| Multi-turn budget persistence & anti-bypass (`add_to_cart` / `update_cart_item`) | `mcp.test.ts` Test 3: sets `max_budget_rupees: 300`, tests subsequent add without budget AND attempt to raise to `500` → both `BUDGET_EXCEEDED` |
| Confirmation expiry, replay, `CART_CHANGED`, and 5-way concurrent `place_order` | `mcp.test.ts` Test 3 (`CART_CHANGED`, `CONFIRMATION_EXPIRED`, 5x `Promise.all` → 1 order / 4 errors, `CONFIRMATION_ALREADY_USED`) + `cart_guardrails_orders.test.ts` Test 2 |
| High-value `> ₹2,000` extra confirmation & cross-user isolation | `mcp.test.ts` Test 4 (`jainConn` vs `eggConn` concurrent `Promise.all`, cross-user confirmation `CONFIRMATION_INVALID`, missing `high_value_confirmed` → `HIGH_VALUE_CONFIRMATION_REQUIRED`, cross-user `track_order` → `ORDER_NOT_FOUND`) |
| Malicious restaurant descriptions (`R041` pre-approved) & repeated connect/close cleanup | `mcp.test.ts` Test 5 (3x connect/close loop + `R041` injection description cannot bypass `place_order` confirmation) |
