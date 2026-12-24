# 12 — Development Phases, Schedule & Critical Path

**Start Date:** Tuesday, December 22, 2026  
**Submission Deadline:** Saturday, December 26, 2026  

---

## 1. Phase Schedule & Exit Gates

### Phase 0 — Research and Project Foundation (Target: Tuesday, Dec 22) — `COMPLETE`
- **Deliverables:** Dataset audit, requirements register, tech stack verification, system architecture + 12 Mermaid diagrams, DB schema, MCP contract, agent design, security & threat model, 40-intent eval strategy, UI/UX plan, tracking docs, `AGENTS.md`, `README.md`, `ARCHITECTURE.md`, `.env.example`, `.gitignore`.
- **Exit Gate:** All Phase 0 docs exist, cross-document consistency verified, local Git commit created, user approval requested.

### Phase 1 — Commerce Backend (Target: Tuesday evening → Wednesday) — `COMPLETE` (Verified `10/10` unit + `16/16` integration/security + smoke test)
- **Tasks:** pnpm monorepo setup (`apps/server`, `apps/web`, `packages/shared`), Prisma 7 schema & Neon migration, idempotent JSON dataset seeder (`R001..R120`, `D0001..D3000`), Argon2id + JWT auth, profile/addresses CRUD, `POST /api/eval/token`, restaurant & menu search/filter APIs, Haversine + prep ETA engine, cart CRUD & versioning, deterministic guardrails, `OrderConfirmation` & atomic `place_order`, timestamp-driven persistent order simulator + SSE tracking, Vitest + Supertest integration suite.
- **Exit Gate:** Complete ordering workflow works via authenticated backend REST APIs without any LLM, and all Layer A backend integration tests pass.

### Phase 2 — Remote MCP Server (Target: Wednesday) — `COMPLETE` (Verified `30/30` tests + 18-step MCP smoke test)
- **Tasks:** Official `@modelcontextprotocol/sdk@1.32.3` integration, stateless Streamable HTTP transport mounted on `/mcp`, per-request Bearer JWT auth + Origin DNS-rebinding guard, 8 mandatory tools + 5 supporting tools with Zod input/output schemas & `structuredContent`, predictable error codes, multi-turn budget persistence across cart tools, real MCP Client SDK integration & smoke tests.
- **Exit Gate:** Passed (`10/10` unit + `20/20` server/MCP tests + `smoke:phase2` verified).

### Phase 3 — Genie AI Agent (Target: Thursday) — `COMPLETE` (Verified `38/38` unit/integration tests + `15/15` live Groq E2E scenarios)
- **Tasks:** `@ai-sdk/groq@4.0.101` (`openai/gpt-oss-120b` primary + `openai/gpt-oss-20b` / `qwen/qwen3.8-27b` mid-turn fallback) + `@ai-sdk/google@4.0.148` optional, `@ai-sdk/mcp@2.0.121` client connecting over Streamable HTTP to `/mcp`, untrusted description sanitization (`sanitizeMcpPayloadForLlm`), compact LLM projections (`compactResultForLlm`), bounded tool loop (`maxSteps=8`, `AGENT_TIMEOUT_MS=25000`, `maxRetries=0`), conversation & tool-trace persistence (`20261223170125_phase3_agent_conversations`), SSE streaming (`/api/chat`) with `recommendations` / `cart_sync` / `preview_ready` / `order_placed` events, conversation CRUD + deterministic `/approve` & `/reject` endpoints, turn-boundary confirmation gate + `> ₹2,000` second gate, 7 deterministic agent tests (`agent.test.ts`), and 15 live Groq scenarios (`live.groq.ts`).
- **Exit Gate:** Passed (`10/10` unit + `28/28` server tests + `15/15` live Groq E2E scenarios verified).

### Phase 4 — Frontend and User Experience (Target: Thursday → Friday) — `COMPLETE` (Verified `4/4` Playwright E2E + live Groq browser checkout)
- **Visual Design:** User-approved **Warm Kitchen Editorial** (`#FAF7F2`, `#1C1917`, `#E85D04`, `Fraunces` + `Plus Jakarta Sans` + `JetBrains Mono`, liquid-glass surfaces, custom SVG `BrandMark`, local category imagery `ADR-013`).
- **Tasks:** Next.js 16 + Tailwind CSS v4 + Framer Motion + Lucide app across 13+ routes (`/`, `/login`, `/signup`, `/onboarding`, `/chat`, `/chat/[id]`, `/restaurants`, `/restaurants/[id]`, `/cart`, `/orders`, `/orders/[id]`, `/profile`, `/addresses`, `/mcp-docs`), same-origin BFF `HttpOnly` cookie proxy (`/api/backend/[...path]`, `/api/demo-eval-login`, `/api/mcp-discover` per `ADR-012`), 3-pane Genie workspace (conversation sidebar, chunk-safe SSE chat, dish cards, expandable `ToolTracePanel`, live `LiveCartPanel`, 1-stage & `> ₹2,000` 2-stage HITL `OrderPreviewCard`), live SSE order tracker (`EventSource`), root `concurrently` `pnpm dev` + Windows `run.bat`, Playwright desktop (`1440px`) + mobile (`390px`) E2E tests and 7 verified screenshots (`docs/screenshots/01..07_*.png`).
- **Exit Gate:** Passed (`4/4` Playwright E2E scenarios including live Groq chat ordering, `38/38` unit/server tests, `pnpm build`, `pnpm typecheck`, `pnpm format:check`).

### Phase 5 — Security Audit & Evaluations (Target: Friday)
- **Tasks:** Full Layer A security suite (IDOR, allergen traps, diet traps, budget traps, closed restaurants, replay/concurrency, 8 prompt injections), Layer B evaluation runner across ≥25 (target all 40) official intents, failure analysis (`evals/FAILURE_LOG.md`), bug fixes + regression tests, export final reproducible metrics.
- **Exit Gate:** 0% allergen/diet/injection/replay violations on safety suite; reproducible Layer B results ready for `README.md`.

### Phase 6 — Bonus Features (Target: Friday — ONLY if Phases 1–5 are green)
- **Strict Priority Order:** 1. Preference memory → 2. Live tracking polish → 3. Hinglish support → 4. Voice I/O → 5. Time-of-day suggestions → 6. Group ordering → 7. Weather suggestions → 8. Optional eval/MCP playground UI.
- **Exit Gate:** Every shipped bonus feature works cleanly without regressing P0.

### Phase 7 — Deployment & Final Audit (Target: Saturday, Dec 26)
- **Tasks:** Deploy Neon DB + migrations + seed, deploy `apps/server` (Railway/Render) + `apps/web` (Vercel), verify public `POST /api/eval/token` & `/mcp` via MCP Inspector against live URL, run production smoke tests, update `README.md`, `ARCHITECTURE.md`, `INTERVIEW_PREP.md`, push to user-approved GitHub repo, dry-run demo walkthrough.
- **Exit Gate:** Judges can independently obtain a token from `POST /api/eval/token`, connect to `/mcp`, and use the deployed Genie web app.

---

## 2. Critical Path & Contingency Plan

**Critical Path:** `Phase 1 (Commerce + Guardrails)` → `Phase 2 (/mcp)` → `Phase 3 (Genie Agent)` → `Phase 5 (Security + 40-Intent Evals)` → `Phase 7 (Public Deployment)`.

**Schedule Risk & Contingency Rules (4-day build):**
1. **Cut Phase 6 completely** if Phase 5 finishes later than Friday evening. Bonus features are worth ≤30 pts only on top of a rock-solid 100-pt core.
2. **UI Scope Compression:** If time tightens on Thursday/Friday, ship a super clean, responsive `/chat`, `/login`, `/signup`, `/orders/[id]` first before polishing `/restaurants` browse cards or P3 playground.
3. **LLM Quota Fallback:** If Gemini AI Studio hits RPM limits during 40-intent evals, switch eval runner pacing (e.g., 4–6s delay between intents) or fall back to Groq `openai/gpt-oss-120b`.
