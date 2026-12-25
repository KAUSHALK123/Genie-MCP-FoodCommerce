# Session Log — Twiggy Genie

---

## Session 001
- **Session ID:** `S-001`
- **Date:** 2026-12-22
- **Phase:** Phase 0 — Research, Documentation and Project Planning
- **Session Objective:** Inspect environment, acquire and audit official dataset, research tech stack & MCP SDK, design architecture/DB/MCP/agent/security/evals, initialize docs-first repository structure, and commit Phase 0 locally.
- **Files Inspected:**
  - `data/twiggy_genie_v1/README.md`
  - `data/twiggy_genie_v1/restaurants.json`, `restaurants.csv`
  - `data/twiggy_genie_v1/dishes.json`, `dishes.csv`
  - `data/twiggy_genie_v1/intents.json`
- **Files Created:**
  - `research/DATASET_RESEARCH.md`, `MCP_RESEARCH.md`, `AGENT_FRAMEWORK_RESEARCH.md`, `LLM_PROVIDER_RESEARCH.md`, `SECURITY_RESEARCH.md`, `DEPLOYMENT_RESEARCH.md`
  - `prd/00_PROJECT_OVERVIEW.md` through `prd/17_REQUIREMENTS_TRACEABILITY.md` (18 files)
  - `tracking/PROGRESS.md`, `SESSION_LOG.md`, `DECISIONS.md`, `KNOWN_ISSUES.md`, `INTERVIEW_PREP.md`, `NEXT_SESSION.md`
  - `AGENTS.md`, `README.md`, `ARCHITECTURE.md`, `.env.example`, `.gitignore`
  - `.gitkeep` in `apps/web`, `apps/server`, `packages/shared`, `evals`, `tests`, `scripts`
- **Files Modified:** None (clean workspace start; original dataset preserved untouched).
- **Decisions Made:** Recorded `ADR-001` through `ADR-007` in `tracking/DECISIONS.md`.
- **Commands Executed:**
  - Environment check (`node -v`, `pnpm -v`, `git --version`)
  - `Invoke-WebRequest` + `Expand-Archive` for `twiggy_genie_v1.zip`
  - `npm view` version lookups for MCP SDK, Vercel AI SDK, Next.js, Express, Prisma, Zod, Argon2, Vitest
  - Read-only Node.js audit scripts (stored in conversation scratch dir) verifying 120 restaurants, 3,000 dishes, 40 intents, 8 prompt injections, City × Cuisine matrix
  - `git init`, `git add`, `git commit` (at session end)
- **Test Results:** N/A (Phase 0 documentation only; no app code implemented).
- **Problems Encountered:**
  - Dataset anomalies discovered: `spice_level: 0` exists (430 dishes), 882 duplicate dish names within same restaurant, `"peanut"` vs `"peanuts"` naming mismatch, `Spice House 7` (Intent #6) absent while `R007 Dosa Junction 7` holds Bengaluru injection, Pune/Delhi have 0 Biryani restaurants (Intent #5/#15/#29). Documented in `DATASET_RESEARCH.md` and `KNOWN_ISSUES.md`.
- **Pending Tasks:** All Phase 1–7 implementation tasks.
- **Commit Hash:** *(Recorded immediately after final Phase 0 commit)*
- **Next Session Recommendation:** Obtain user approval, then execute Phase 1 (monorepo setup, Prisma schema, seed script, auth, commerce API, ETA, cart, confirmation, order simulator, Layer A backend tests).

---

## Session 002
- **Session ID:** `S-002`
- **Date:** 2026-12-23
- **Phase:** Phase 1 — Commerce Backend
- **Session Objective:** Configure Neon PostgreSQL (`production` + isolated `test` branch), scaffold pnpm monorepo (`@twiggy/shared`, `@twiggy/server`), implement Prisma schema, migrations, dataset seeder, auth, profiles, evaluator token, catalog/ETA search, deterministic guardrails, cart, confirmation tokens, atomic order placement, persistent order simulator, tests, and documentation.
- **Files Inspected:** `AGENTS.md`, `tracking/PROGRESS.md`, `prd/03_FEATURES.md`, `prd/14_ACCEPTANCE_CRITERIA.md`, `prd/15_API_CONTRACT.md`, `prd/12_DEVELOPMENT_PHASES.md`, `prd/17_REQUIREMENTS_TRACEABILITY.md`, `neon.ts`, `.gitignore`, `pnpm-workspace.yaml`.
- **Files Created:**
  - `pnpm-workspace.yaml`, `package.json`, `tsconfig.base.json`, `.prettierrc`, `.env` (gitignored)
  - `packages/shared/` (`package.json`, `tsconfig.json`, `src/constants/domain.ts`, `src/errors/codes.ts`, `src/utils/eta.ts`, `src/utils/guardrails.ts`, `src/schemas/index.ts`, `src/index.ts`, `tests/eta.test.ts`, `tests/guardrails.test.ts`)
  - `apps/server/` (`package.json`, `tsconfig.json`, `vitest.config.ts`, `prisma.config.ts`, `prisma/schema.prisma`, `prisma/migrations/20261223160428_init/migration.sql`, `prisma/seed.ts`, `src/config/env.ts`, `src/utils/logger.ts`, `src/database/prisma.ts`, `src/types/express.d.ts`, `src/middleware/*`, `src/modules/*`, `src/services/commerce.ts`, `src/app.ts`, `src/server.ts`, `tests/*`)
- **Files Modified:** `.env.example`, `.gitignore` (by `neon init`), `README.md`, `prd/03_FEATURES.md`, `prd/12_DEVELOPMENT_PHASES.md`, `prd/14_ACCEPTANCE_CRITERIA.md`, `prd/15_API_CONTRACT.md`, `prd/17_REQUIREMENTS_TRACEABILITY.md`, `tracking/*`.
- **Commands Executed & Results:**
  - `npm i -g neon@latest` (`neon@9.23.0`), `neon login`, `neon init`, `neon branches create --name test --no-secrets`
  - `pnpm install`, `pnpm typecheck`, `pnpm build` (0 errors)
  - `prisma migrate dev --name init` (`production`) & `db:migrate:test` (`test` branch) — succeeded
  - `pnpm db:seed` (twice for idempotency: `1904ms`, `1928ms`) & test branch seed (`2451ms`) — `120` restaurants, `3,000` dishes, `6` cities
  - `pnpm test` (`10/10` `@twiggy/shared` + `16/16` `@twiggy/server` passed)
  - `pnpm smoke:phase1` (`smokeOk: true`, `13087ms`)
- **Problems Encountered & Resolved:**
  - Prisma 7 `DoublePrecision` schema error → changed to `Float`.
  - Express v5 `TS2742` declaration error → added explicit `: Express` / `: ExpressRouter` return/const annotations.
  - Seed transaction `P2028` 120s timeout over Neon TLS → replaced 3,120 individual upserts with bulk `jsonb_to_recordset` (`~1.9s`).
  - Compiled `dist/src/config/env.js` `.env` lookup mismatch → fixed with `loadNearestEnv()` and `"start": "node dist/src/server.js"`.
- **Next Session Recommendation:** Obtain explicit approval, then execute Phase 2 (Remote `/mcp` Server).

---

## Session 003
- **Session ID:** `S-003`
- **Date:** 2026-12-23
- **Phase:** Phase 2 — Remote MCP Server
- **Session Objective:** Verify Phase 1 state, install official `@modelcontextprotocol/sdk`, implement authenticated Streamable HTTP `/mcp` server exposing 8 mandatory + 5 supporting tools reusing `commerce.ts`, verify with real MCP client SDK tests, 18-step smoke test, and MCP Inspector CLI.
- **Files Inspected:** `AGENTS.md`, `apps/server/src/services/commerce.ts`, `apps/server/src/middleware/auth.ts`, `apps/server/src/app.ts`, `@modelcontextprotocol/sdk` `.d.ts` and `.js` internals (`mcp.js`, `streamableHttp.js`, `webStandardStreamableHttp.js`, `client/index.js`, `client/streamableHttp.js`).
- **Files Created:**
  - `apps/server/src/mcp/auth.ts`, `errors.ts`, `schemas.ts`, `tools.ts`, `server.ts`, `transport.ts`
  - `apps/server/tests/mcp.test.ts`, `apps/server/tests/smoke.phase2.ts`
- **Files Modified:**
  - `packages/shared/src/schemas/index.ts`, `apps/server/src/modules/carts/cart.service.ts` (multi-turn `max_budget_rupees` persistence)
  - `apps/server/src/app.ts`, `apps/server/package.json`, `package.json`, `pnpm-lock.yaml`
  - `README.md`, `ARCHITECTURE.md`, `research/MCP_RESEARCH.md`, `prd/03_FEATURES.md`, `prd/04_TECH_STACK.md`, `prd/07_MCP_CONTRACT.md`, `prd/09_SECURITY_GUARDRAILS.md`, `prd/12_DEVELOPMENT_PHASES.md`, `prd/14_ACCEPTANCE_CRITERIA.md`, `prd/16_DEPLOYMENT_PLAN.md`, `prd/17_REQUIREMENTS_TRACEABILITY.md`, `tracking/*`.
- **Test Results:**
  - `pnpm typecheck`, `pnpm build`, `pnpm format`: 0 errors.
  - `pnpm test`: `10/10` `@twiggy/shared` + `20/20` `@twiggy/server` passed (`30/30` total).
  - `pnpm smoke:phase2`: passed (`mcpSmokeOk: true`, `13` tools discovered).
  - `@modelcontextprotocol/inspector@2.20.0 --cli`: verified `tools/list` (`13` tools) & `tools/call search_restaurants`.
- **Problems Encountered & Resolved:**
  - `StreamableHTTPServerTransport` expects `IncomingMessage & { auth?: AuthInfo }` rather than Express `AuthenticatedContext` → bridged cleanly in `transport.ts`.
  - Upstream `@modelcontextprotocol/sdk@1.32.3` `Client.callTool` validates `structuredContent` on `isError: true` after `listTools()` → omitted `structuredContent` on errors while keeping JSON error envelope in `content[0].text` (`KI-009`).
  - Missing `delivery_address` property in `trackOrderOutputSchema` caught by strict client validator → added `delivery_address` schema.
- **Next Session Recommendation:** Obtain explicit approval and `GEMINI_API_KEY`, then implement Phase 3 (Genie AI Agent).

---

## Session 004
- **Session ID:** `S-004`
- **Date:** 2026-12-23
- **Phase:** Phase 3 — Genie AI Agent
- **Session Objective:** Install Vercel AI SDK + Groq + MCP packages, add Postgres conversation/message/tool-log tables, implement Genie MCP client orchestrator (`@ai-sdk/mcp` over HTTP `/mcp`), turn-boundary consent gate (`humanApprovedAt` + `> ₹2,000` `highValueApprovedAt`), SSE chat + `/api/conversations/*`, verify deterministic & 15 live Groq E2E scenarios, update docs & Interview Prep, and commit locally.
- **Files Created:**
  - `apps/server/prisma/migrations/20261223170125_phase3_agent_conversations/migration.sql`
  - `apps/server/src/modules/agent/{types,sanitizer,consent,providers,prompt,mcpClient,orchestrator,chat.routes}.ts`
  - `apps/server/tests/agent.test.ts`, `apps/server/tests/live.groq.ts`, `apps/server/scripts/chat-cli.ts`
- **Files Modified:**
  - `packages/shared/src/{errors/codes.ts,schemas/index.ts}`
  - `apps/server/{package.json,prisma/schema.prisma,src/app.ts,src/server.ts,src/config/env.ts,src/middleware/auth.ts,tests/helpers/testDb.ts}`
  - `.env.example`, `README.md`, `ARCHITECTURE.md`, PRDs, Research docs, Tracking docs.
- **Test Results:**
  - `MockLanguageModelV4` + real HTTP `/mcp` suite (`agent.test.ts`): `7/7` passed.
  - Full regression (`@twiggy/shared` `10/10` + `@twiggy/server` `28/28` + `smoke:phase1` + `smoke:phase2`): verified cleanly.
  - Mandatory live Groq 15-scenario E2E (`pnpm --filter @twiggy/server test:live-groq`): `15/15` passed (`53,904` total tokens, `3,865 ms` avg latency).
- **Problems Encountered & Resolved:**
  - Initial live Groq run hit 25s timeouts due to AI SDK default `maxRetries: 2` sleeping inside `429` TPM backoff (~10.9k tokens/turn). Fixed via `compactResultForLlm`, `reasoningEffort: "low"`, `maxRetries: 0`, and `onStepFinish` mid-turn resume across `openai/gpt-oss-120b` → `openai/gpt-oss-20b` → `qwen/qwen3.8-27b`.
  - Allergen test fixture queried `NOT: { allergens: { has: "peanuts" } }` vs DB `"peanut"`, and `placeOrder` returns `order_id` (`ORD-...`) rather than `id` — both aligned cleanly.
- **Next Session Recommendation:** Obtain explicit user approval for visual design (colors, typography, branding, motion), then execute Phase 4 (Next.js Web Frontend).

---

### Session 005 — Phase 4: Premium Frontend & Full-Stack Integration
- **Date:** 2026-12-24
- **Goal:** Implement the user-approved Warm Kitchen Editorial Next.js 16 frontend (`apps/web`), same-origin BFF cookie security layer, 3-pane Genie AI workspace, live cart & SSE order tracking, Windows `run.bat`, and real Playwright desktop/mobile E2E tests (including live Groq ordering).
- **Files Created / Modified:**
  - `apps/web/{package.json,next.config.ts,postcss.config.mjs,tsconfig.json,playwright.config.ts,scripts/run-e2e.mjs}`
  - `apps/web/public/images/{hero-spread,cat-biryani,cat-south-indian,cat-dessert}.jpg`
  - `apps/web/src/app/api/{backend/[...path]/route.ts,demo-eval-login/route.ts,mcp-discover/route.ts}`
  - `apps/web/src/app/{globals.css,layout.tsx,page.tsx}` and 13+ App Router routes (`login`, `signup`, `onboarding`, `chat`, `chat/[id]`, `restaurants`, `restaurants/[id]`, `cart`, `orders`, `orders/[id]`, `profile`, `addresses`, `mcp-docs`)
  - `apps/web/src/{contexts,lib,components}/*` (including `GenieWorkspace`, `LiveCartPanel`, `ToolTracePanel`, `OrderPreviewCard`, `DishCard`, `SafeMarkdown`, `BrandMark`, `AppNavbar`, `RequireAuthGuard`, `SafetyBadgeStrip`)
  - `apps/web/tests/e2e/{commerce-and-ui.spec.ts,live-groq-chat.spec.ts}`
  - Root `package.json`, `run.bat`, `pnpm-lock.yaml`, `docs/screenshots/01..07_*.png`, `README.md`, `ARCHITECTURE.md`, PRDs, and `tracking/*`.
- **Problems Encountered & Resolved:**
  - Re-ran `pnpm db:generate` after adding `@twiggy/web` and running `pnpm install` so workspace Prisma client artifacts stayed synchronized.
  - Resolved Playwright strict-mode heading conflicts caused by Next.js 16's `#__next-route-announcer__` alert element by scoping assertions to `getByRole("heading", ...)`.
  - Avoided rapid cart `+` click race condition against `Preview Order & Confirm` by ensuring quantity mutation completes before preview generation.
  - Fixed `SafeMarkdown.tsx` table separator row filtering (`| --- |` / Unicode dash separators) after inspecting `05_genie_mobile.png`.
- **Next Session Recommendation:** Obtain explicit user approval to begin **Phase 5 — Security Audit & 40-Intent Evaluation Suite (`evals/`)**.

---

### Session 006 — Phase 5: Security Audit, Bugs Fixed & 40-Intent Evaluation Baseline
- **Date:** 2026-12-24
- **Goal:** Build reproducible `evals/` benchmark (`eval:mcp`, `eval:perf`, `eval:official`, `eval:hidden`), execute standalone MCP 13-tool audit & 40-intent official dataset evaluation, expand Layer A adversarial security tests (`security_audit_phase5.test.ts`), audit frontend & dependencies (`pnpm audit --prod`), and record honest `production_audit/` scorecards.
- **Outcomes:**
  - `pnpm test`: **44/44 passed** (`10` `@twiggy/shared` + `34` `@twiggy/server`, including 6 new tests in `security_audit_phase5.test.ts`).
  - `pnpm eval:mcp`: **13/13 MCP tools passed** (`657 ms` avg latency).
  - `pnpm eval:official` (40 intents): `40/40` executed (`32/40` = `80%`, `0` diet/allergen/budget/unauthorized/injection violations).
  - Fixed `BUG-P5-01..07` (`prompt.ts` ₹0 fee, `orchestrator.ts` manual-cart budget sync + 429 error wrapping, `consent.ts` conditional rejection, `mcpClient.ts` & `GenieWorkspace.tsx` `sample_safe_dishes` key alignment, `catalog.service.ts` filler-query & substring cuisine filtering, `restaurants/page.tsx` Seafood cuisine option).
  - `eval:hidden` hit Groq daily TPD exhaustion cleanly documented in `production_audit/03_AGENT_EVALUATION.md`.


---

### Session 007 — Phase 6: Bonus Features & Competitive Advantage
- **Date:** 2026-12-24
- **Goal:** Implement optional competitive bonus capabilities (Voice STT/TTS, Hinglish NLU & safety, Collaborative Group Ordering with live SSE & host-only atomic checkout, Time + Open-Meteo Context Recommendations, Interactive `/mcp-docs` Playground & Filtered Evaluation Dashboard) while preserving core safety, warm editorial UX, and 100% honest reporting.
- **Files Created / Modified:**
  - **Voice & Hinglish (`f206a3d`):** `apps/server/src/modules/voice/voice.routes.ts`, `apps/server/src/modules/agent/{prompt,consent,orchestrator}.ts`, `apps/web/src/components/{VoiceControls,GenieWorkspace}.tsx`, `apps/server/tests/{voice_hinglish.test.ts,live.hinglish.ts}`.
  - **Group Ordering (`b8e7b07`):** `packages/shared/src/errors/codes.ts`, `apps/server/prisma/{schema.prisma,migrations/20261224163400_phase6_group_ordering/migration.sql}`, `apps/server/src/modules/groups/{groupEvents.ts,group.service.ts,group.routes.ts}`, `apps/web/src/app/groups/{page.tsx,[id]/page.tsx,join/[token]/page.tsx}`, `apps/web/src/app/api/backend/[...path]/route.ts`, `apps/web/src/components/AppNavbar.tsx`, `apps/server/tests/groups.test.ts`.
  - **Context, Interactive MCP Playground, Eval Filters & Tests (Final Phase 6 Commit):** `apps/server/src/modules/context/{context.service.ts,context.routes.ts}`, `apps/server/src/app.ts`, `apps/web/src/app/api/{mcp-execute/route.ts,eval-report/route.ts}`, `apps/web/src/app/mcp-docs/page.tsx`, `apps/web/scripts/run-e2e.mjs`, `apps/server/tests/context_playground.test.ts`, `apps/web/tests/e2e/phase6-bonuses.spec.ts`, `docs/screenshots/08..10_*.png`, PRDs, `README.md`, `ARCHITECTURE.md`, and `tracking/*`.
- **Verification Results:**
  - `pnpm build` (`shared`, `server`, `web`) & `pnpm typecheck` & `pnpm format`: `0` errors.
  - `pnpm test`: **`52/52` passed** (`10/10` `@twiggy/shared` + `42/42` `@twiggy/server` across 10 files).
  - Playwright E2E (`commerce-and-ui.spec.ts` + `phase6-bonuses.spec.ts`): **`6/6` passed (`59.4s`)** against isolated `:4010` / `:3010` / `TEST_DATABASE_URL`, including 2-browser SSE Group Ordering sync & real Order creation, `/mcp-docs` live tool execution, and IST/Open-Meteo context banner.
- **Next Session Recommendation:** Obtain explicit user approval to begin **Phase 7 — Production Cloud Deployment (Vercel + Railway/Render + Neon) & External Smoke Verification**.


---

### Session 008 — Phase 7: Deployment Readiness, Hardening & Hackathon Submission Prep
- **Date:** 2026-12-24
- **Goal:** Complete all local Phase 7 preparation without pushing or deploying prematurely: audit requirements/security/DB/hosting tiers, add proxy SSE hardening & deployment manifests (`render.yaml`, `railway.toml`, `apps/web/vercel.json`), polish `README.md`, `prd/16_DEPLOYMENT_PLAN.md`, `demo/DEMO_SCRIPT.md`, `demo/INTERVIEW_QUICK_REVISION.md` (52 Q&As + 3 mandatory walkthroughs), `SUBMISSION_CHECKLIST.md`, and run final pre-deploy regression checks.
- **Outcomes:**
  - Verified zero `.env`/secrets in Git files or history; verified Neon main DB has `3` migrations, `120` restaurants, `3,000` dishes, `6` cities.
  - Added `X-Accel-Buffering: no` across all 3 Express SSE endpoints, `maxDuration = 120` & `force-dynamic` on `/api/backend/[...path]`, dynamic `NEXT_PUBLIC_API_BASE_URL` on `/mcp-docs`, hardened `run.bat`, and updated `.env.example`.
  - Audited production dependencies (`pnpm audit --prod` flagged 2 transitive `@prisma/client>prisma` advisories: `effect` ReDoS + unused `mysql2`).
  - Status: **READY FOR DEPLOYMENT** (pending user approval for external GitHub push & cloud deploy).


---

### Session 009 — Phase 7: Cloud Deployment (Railway + Vercel), Live Verification & Production Bug Fixes
- **Date:** 2026-12-25
- **Goal:** Deploy `apps/server` to Railway (`twiggy-server`) and `apps/web` to Vercel (`twiggy-genie`), fix any deployment-specific defects, run real external `/mcp` SDK verification (`14` steps) and live production Playwright browser checks, capture deployed screenshots, and update docs/checklists cleanly.
- **Live URLs Deployed & Verified:**
  - Frontend: `https://twiggy-genie-plum-eta.vercel.app` (`ssoProtection: off`)
  - Backend & API: `https://twiggy-server-production.up.railway.app` (`/ready` `db: "connected"`)
  - Public MCP: `https://twiggy-server-production.up.railway.app/mcp` (`14/14` external SDK verification passed)
  - Public Evaluator: `POST https://twiggy-server-production.up.railway.app/api/eval/token`
  - GitHub: `https://github.com/KAUSHALK123/Genie-MCP-FoodCommerce`
- **Deployment Bugs Caught & Fixed:**
  1. `apps/web/src/app/api/mcp-execute/route.ts` imported undeclared `"zod"` (blocked strict pnpm Vercel build) → replaced with zero-dependency strict runtime `parseExecutePayload()`.
  2. Vercel enabled `ssoProtection` (`vercel_authentication`) by default on `.vercel.app` → disabled cleanly via `vercel project protection disable` so judges can access publicly.
  3. `apps/web/src/app/mcp-docs/page.tsx` Playground `SAMPLE_TOOL_ARGS` used camelCase (`maxPriceRupees`, `restaurantId`) instead of snake_case MCP schemas → updated to snake_case (`max_price_rupees`, `restaurant_id`, `dish_id`, `order_id`).
  4. HTTP/2 SSE stream teardown across Railway → Vercel proxy could stall waiting on `Connection: keep-alive` → removed hop-by-hop `Connection` header in `apps/web/src/app/api/backend/[...path]/route.ts` and cancelled reader immediately upon `done`/`error` in `streamChatSse` (`apps/web/src/lib/api.ts`).
- **Verification Results:**
  - External `@modelcontextprotocol/sdk` (`verify_public_mcp.mjs`): **`14/14` steps passed (`56,675 ms`)**.
  - Production Playwright audit (`verify_public_web.mjs` + `verify_order_logout.mjs`): Verified landing (`1440px` & `375px`), `HttpOnly` cookie demo login, IST/Open-Meteo context banner, mocked Voice dictation UI, live Groq streaming (`openai/gpt-oss-120b`), MCP trace, cart sync, explicit approval, live SSE order tracking (`prod_07_order_tracking.png`), `/mcp-docs` live Playground, and 2-browser Group SSE checkout.
