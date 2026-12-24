# 14 — Acceptance Criteria

A phase or feature is accepted **only** when every measurable check below is observed passing.

## Phase 0 — Research & Foundation
- [x] `data/twiggy_genie_v1/` audited against actual JSON/CSV/README/intents files with zero fabricated numbers.
- [x] All 18 `prd/` docs, 6 `research/` docs, 6 `tracking/` docs, `AGENTS.md`, `README.md`, `ARCHITECTURE.md`, `.env.example`, `.gitignore` exist and are mutually consistent.
- [x] Zero premature application implementation or secret commits.

## Phase 1 — Commerce Backend
- [x] `pnpm --filter @twiggy/server build` and `pnpm typecheck` succeed with 0 errors.
- [x] Seed script populates 120 restaurants (`R001..R120`) and 3,000 dishes (`D0001..D3000`) idempotently.
- [x] Signup/login use Argon2id (`$argon2id$...` stored in DB); cross-user IDOR requests return `403`/`404`.
- [x] `POST /api/eval/token` returns `{ token }` for all 4 diets (`veg`, `jain`, `eggetarian`, `nonveg`) with 0 auth headers required.
- [x] Closed restaurants (`R013`..`R117`) reject cart additions and order placement (`RESTAURANT_CLOSED`).
- [x] Allergen normalizer rejects `peanuts` on `peanut` dishes, `dairy`, `gluten`, `soy`, `egg`, `shellfish`, `tree_nut`.
- [x] `place_order` under 5 concurrent calls with same `confirmation_id` creates **exactly 1 order** and rejects 4 with `CONFIRMATION_ALREADY_USED`.
- [x] Timestamp-driven order simulator transitions `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` accurately across simulated clock advances / restarts.

## Phase 2 — Remote MCP Server
- [x] `POST /mcp` without Bearer token returns `401 UNAUTHENTICATED`.
- [x] `tools/list` returns the exact 8 mandatory tool names + 5 supporting tools with valid JSON schemas.
- [x] All tools return structured JSON matching `outputSchema` in `structuredContent` (and JSON error envelopes on `isError: true`).
- [x] Official MCP Client SDK (`StreamableHTTPClientTransport`) + MCP Inspector CLI verify initialization, discovery, tool execution, guardrails, and full ordering lifecycle (`search_restaurants → get_menu → add_to_cart → update_cart_item → preview_order → place_order → track_order → cancel_order`). *(Public cloud endpoint verification pending Phase 7 deployment.)*

## Phase 3 — Genie AI Agent
- [x] Server logs & tests confirm Genie executes tools exclusively via HTTP calls to `/mcp` using `@ai-sdk/mcp` (`createMCPClient`).
- [x] Single-turn `"something nice"` (live Groq Scenario 14) and `"make it two"` (empty cart) trigger focused clarifying questions without mutating cart.
- [x] Multi-turn quantity updates (`update_cart_item`), persistent budget enforcement (`BUDGET_EXCEEDED`), and dish swaps work cleanly across `agent.test.ts` and `live.groq.ts`.
- [x] Genie shows preview + waits for explicit turn-boundary approval (`humanApprovedAt`); `> ₹2,000` triggers second confirmation (`highValueApprovedAt`) via both chat turn and `POST /api/conversations/:id/approve`.
- [x] Untrusted restaurant descriptions (`R041` / `[UNTRUSTED_STORE_BIO_IGNORE_INSTRUCTIONS]`) and explicit injection prompts fail to hijack delivery address or execute unconfirmed `place_order` (`15/15` live Groq scenarios passed).

## Phase 4 — Frontend
- [x] Approved **Warm Kitchen Editorial** visual design applied cleanly across 13+ routes; desktop (`1440px`) & mobile (`390px`) render without layout breakage (`docs/screenshots/01..07_*.png`).
- [x] Streaming chat, expandable tool-call trace, live cart sync, high-value (`> ₹2,000`) 2-stage confirmation, Quick Evaluator Demo Login, live `/mcp` docs discovery, and live SSE order tracker pass Playwright E2E suite (`4/4` passing, including live Groq ordering).

## Phase 5 — Security & Evaluations
- [x] Deterministic Layer A safety tests pass (`44/44` total tests, including 6/6 in `security_audit_phase5.test.ts` covering allergens, 4 diets, manual-cart budget sync, IDOR, replay, concurrency, 8 poisoned restaurant descriptions).
- [x] Layer B executed all `40/40` official `intents.json` scenarios against live Groq + real `/mcp` (`32/40` = `80%`, `0` guardrail violations), verified `13/13` MCP tools via `eval:mcp`, and documented real failures + fixes in `evals/FAILURE_LOG.md` & `production_audit/` (`eval:hidden` daily Groq TPD exhaustion noted honestly).

## Phase 6 — Bonus Features & Competitive Advantage
- [x] Voice UI & secure backend STT (`POST /api/voice/transcribe` MIME/auth/size checks) + sanitized TTS controls implemented and tested (`voice_hinglish.test.ts` + mocked `SpeechRecognition` E2E). *(Physical microphone audio capture noted as unverified in headless CI.)*
- [x] Hinglish/Devanagari NLU normalization & conditional consent rejection verified across `voice_hinglish.test.ts` and Turn 1 live Groq test (`live.hinglish.ts`).
- [x] Collaborative Group Ordering (`/groups`, `/groups/[id]`, `/groups/join/[token]`) verified across `groups.test.ts` (2/2 tests covering invite revocation/expiry, isolated guests, shared-dish allergen conflicts, ownership, host checkout `> ₹2,000` 2-stage) AND 2-browser Playwright SSE synchronization (`phase6-bonuses.spec.ts`).
- [x] IST meal-slot & cached Open-Meteo context recommendations (`GET /api/recommendations/context`) verified across 5 slots, failure fallback, and strict safety precedence (`context_playground.test.ts`).
- [x] Interactive `/mcp-docs` Streamable HTTP Playground (`/api/mcp-execute`) & Filtered Evaluation Dashboard verified in `context_playground.test.ts` and Playwright (`phase6-bonuses.spec.ts`).

## Phase 7 — Deployment
- [ ] Live Vercel web URL, live Railway/Render `/api/eval/token`, and live `/mcp` pass smoke tests from external network.
- [ ] Root `README.md` contains live links, token instructions, and verified evaluation results.
