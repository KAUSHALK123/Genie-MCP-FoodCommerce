# Architectural Decision Records (DECISIONS.md)

---

### ADR-001: Single Deployable Backend Process for Commerce API, Agent & `/mcp`
- **Context:** We must deliver Commerce API, remote `/mcp` Streamable HTTP server, and Genie Agent (consuming real `/mcp` tools) by Saturday, Dec 26 on free/low-cost hosting.
- **Alternatives Considered:** (A) Three separate backend microservices (`commerce-api`, `mcp-server`, `agent-service`); (B) Single Express server (`apps/server`) with strictly separated logical modules where Genie connects to `/mcp` via real HTTP (`@ai-sdk/mcp`).
- **Selected Approach:** Option B — Single deployable Express service (`apps/server`) with isolated module boundaries.
- **Reasoning:** Fits free-tier PaaS container limits, avoids cross-service deployment/cold-start latency spikes, eliminates Vercel Hobby serverless streaming timeout issues, yet preserves 100% real MCP protocol execution over HTTP.
- **Tradeoffs:** Vertical module discipline required so agent code never imports commerce internals directly (must go through `/mcp`).
- **Approval Status:** Proposed in Phase 0 (pending user approval).

---

### ADR-002: Official MCP TypeScript SDK Line (`v1 @modelcontextprotocol/sdk` vs `v2 @modelcontextprotocol/server`)
- **Context:** npm currently hosts both `@modelcontextprotocol/sdk@1.32.3` (v1) and `@modelcontextprotocol/server@2.6.0` (v2). `@ai-sdk/mcp@2.0.121` and external evaluators connect over Streamable HTTP.
- **Alternatives Considered:** (A) `@modelcontextprotocol/sdk@1.32.3` with explicit `StreamableHTTPServerTransport`; (B) `@modelcontextprotocol/server@2.6.0` with `createMcpHandler`.
- **Selected Approach:** Provisionally prefer `@modelcontextprotocol/sdk@1.32.3` (or verify `@modelcontextprotocol/server@2.6.0` peer compatibility with `@ai-sdk/mcp@2.0.121` and `@modelcontextprotocol/inspector@2.20.0` at Phase 2 start).
- **Reasoning:** Broadest compatibility with current external clients and `@ai-sdk/mcp`'s `StreamableHTTPClientTransport`.
- **Tradeoffs:** v1 is maintenance mode; easy to migrate to v2 handler later because our tool handlers wrap pure commerce services.
- **Approval Status:** Proposed (verify peer deps in Phase 2).

---

### ADR-003: Stateless Per-Request Auth on `/mcp` with Optional Session Support
- **Context:** Free-tier PaaS containers may sleep/restart, and automated judges may send stateless `POST /mcp` calls or stateful initialized sessions.
- **Alternatives Considered:** (A) Strictly stateful in-memory `Map<sessionId, transport>`; (B) Stateless per-request HTTP handling (plus optional `Mcp-Session-Id` support) with 100% state persisted in PostgreSQL.
- **Selected Approach:** Option B — Every HTTP request authenticates Bearer JWT and resolves state from PostgreSQL.
- **Reasoning:** Survives container restarts cleanly and works seamlessly with both stateful clients and single-shot evaluators.
- **Approval Status:** Proposed.

---

### ADR-004: Integer Paise (`pricePaise`) & Zero Delivery Fee (`₹0`)
- **Context:** Dataset prices are integer rupees (`92..706`). Intent #13/#20/#27/#34 tests `"a dessert under 150"`, and Intent #1 tests `"under 300"`.
- **Alternatives Considered:** (A) Add flat ₹30–₹40 delivery fee; (B) Free delivery (`deliveryFeePaise = 0`) + exact integer paise (`price * 100`).
- **Selected Approach:** Option B (`pricePaise = price * 100`, `deliveryFeePaise = 0`).
- **Reasoning:** Avoids floating-point rounding bugs and prevents invented fees from breaking dataset `max_total` expectations (e.g., ₹130 dessert exceeding ₹150).
- **Approval Status:** Proposed.

---

### ADR-005: Timestamp-Driven Persistent Order Lifecycle Simulator
- **Context:** `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` must survive server restarts.
- **Alternatives Considered:** (A) In-memory `setTimeout` / `node-cron`; (B) Persisted target timestamps (`acceptedAtTarget`, etc.) computed at `place_order` and lazily synchronized on read/SSE.
- **Selected Approach:** Option B — Timestamp-driven synchronization inside DB transactions.
- **Reasoning:** Zero dependency on Redis/BullMQ, 100% immune to PaaS sleeps or restarts, deterministic under `SIM_TIME_SCALE` in tests.
- **Approval Status:** Proposed.

---

### ADR-006: Prisma 7 Stable (`7.10.1`) Over Prisma 8 RC
- **Context:** npm lists `prisma@7.10.1` (stable) and `8.0.0-rc.45` (release candidate).
- **Selected Approach:** Pin Prisma `7.10.1` stable.
- **Reasoning:** Avoid RC breaking changes during a 4-day sprint.
- **Approval Status:** Proposed.

---

### ADR-007: Separate Turn Boundary for Genie Human Order Confirmation
- **Context:** Possession of a `confirmation_id` from `preview_order` proves the cart was previewed, NOT that a human clicked/typed approval (the LLM could otherwise call `preview_order` then `place_order` in one step).
- **Selected Approach:** External `/mcp` callers require valid `confirmation_id` (plus `high_value_confirmed: true` if `> ₹2,000`). Genie Web/Agent additionally binds `humanApprovedAt` (and `highValueApprovedAt` if `> ₹2,000`) to a subsequent user turn/UI button click.
- **Approval Status:** Proposed.

---

### ADR-008: Prisma 7 Driver Adapter (`@prisma/adapter-pg`) & `prisma.config.ts`
- **Context:** Prisma `7.10.1` deprecated `url` and `directUrl` inside `schema.prisma` and requires an explicit driver adapter (`@prisma/adapter-pg` + `pg`) at runtime.
- **Selected Approach:** Configure `apps/server/prisma.config.ts` to select `DIRECT_DATABASE_URL` (or `TEST_DIRECT_DATABASE_URL` when `PRISMA_TARGET=test`) for CLI migrations, and instantiate `PrismaClient({ adapter })` in `apps/server/src/database/prisma.ts` using pooled `ACTIVE_DATABASE_URL`.
- **Tradeoffs:** Requires `pg` and `@prisma/adapter-pg` dependencies; enables explicit connection pooling and strict `TEST_DATABASE_URL !== DATABASE_URL` isolation.
- **Approval Status:** Implemented & Verified in Phase 1.

---

### ADR-009: Bulk `jsonb_to_recordset` Dataset Seeding
- **Context:** Upserting 120 restaurants + 3,000 dishes individually over cloud TLS to Neon Singapore exceeded Prisma's 120s interactive transaction timeout (`P2028`).
- **Selected Approach:** Use parameterized PostgreSQL `jsonb_to_recordset(...)` with `ON CONFLICT (id) DO UPDATE` inside `prisma.$transaction`.
- **Reasoning:** Preserves strict Zod validation and full idempotency while reducing total seed time from `>120s` to `~1.9s`.
- **Approval Status:** Implemented & Verified in Phase 1.

---

### ADR-010: Stateless Streamable HTTP Transport (`sessionIdGenerator: undefined`) with Per-Request `McpServer`
- **Context:** `@modelcontextprotocol/sdk@1.32.3` supports both stateful in-memory sessions and stateless per-request Streamable HTTP. Free-tier PaaS containers may sleep/restart, and automated evaluators may issue single-shot requests without session persistence.
- **Selected Approach:** Stateless `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })` creating a fresh request-scoped `McpServer` bound to verified `auth.userId` per `POST /mcp`, returning `405 Method Not Allowed` on `GET /mcp` and `DELETE /mcp` per MCP spec.
- **Reasoning:** Eliminates in-memory session leaks, prevents session hijacking, guarantees horizontal/restart resilience, and keeps 100% of commerce state persisted in PostgreSQL.
- **Approval Status:** Implemented & Verified in Phase 2 (`ADR-002` & `ADR-003` finalized).

---

### ADR-011: Groq Primary with Mid-Turn Per-Step Fallback & Compact LLM Projections
- **Context:** Groq's free tier enforces `8,000` TPM **per model** (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`), and AI SDK's default `maxRetries: 2` sleeps `> 25s` on `429` before throwing, hitting `AGENT_TIMEOUT_MS`. Meanwhile verbose restaurant search JSON (~1,600 tokens) rapidly exhausts single-model TPM during multi-step tool chains.
- **Selected Approach:** Set `LLM_PROVIDER=groq`, `LLM_MODEL=openai/gpt-oss-120b` (`reasoningEffort: "low"`), `maxRetries: 0` on Groq `streamText`, capture completed tool steps via `onStepFinish` to resume cleanly mid-turn on `openai/gpt-oss-20b` / `qwen/qwen3.8-27b` without repeating cart mutations, and strip redundant `_paise`/extra catalog bloat from LLM-facing payloads inside `compactResultForLlm` while preserving full objects for UI SSE events.
- **Approval Status:** Implemented & Verified in Phase 3 (`15/15` live Groq scenarios passed, avg `3,865 ms`).

---

### ADR-012: Next.js Same-Origin BFF Proxy (`HttpOnly` Session Cookie) for Backend REST & SSE
- **Context:** Direct cross-origin calls from `http://localhost:3000` (or future Vercel web origin) to `apps/server` risk cross-site cookie issues in browsers (`SameSite` / third-party cookie restrictions) or tempt frontends into storing raw bearer JWTs in `localStorage`. Meanwhile, Next.js pages need clean SSE streaming (`POST /api/chat`, `GET /api/orders/:id/stream`) and 1-click Evaluator Demo Login (`POST /api/eval/token`).
- **Alternatives Considered:** (A) Store Bearer JWTs in `localStorage` and call `NEXT_PUBLIC_API_BASE_URL` directly; (B) Route all browser REST and SSE requests through first-party Next.js App Router BFF handlers (`/api/backend/[...path]`, `/api/demo-eval-login`, `/api/mcp-discover`) that set/read a first-party `HttpOnly`, `SameSite=Lax` `twiggy_session` cookie and never expose raw tokens to browser JavaScript.
- **Selected Approach:** Option B — Same-origin Next.js BFF proxy forwarding `twiggy_session` as both `Cookie` and `Authorization: Bearer`, stripping `token` from `/auth/login` and `/auth/signup` JSON responses, and piping SSE streams via `ReadableStream` without buffering.
- **Reasoning:** Completely eliminates JWT exposure to XSS/`localStorage`, prevents third-party cookie blocking in future split-domain deployments (Vercel + Railway/Render), and guarantees Evaluator Demo Login works via `HttpOnly` cookies too.
- **Approval Status:** Implemented & Verified in Phase 4 (`4/4` Playwright E2E tests passed).

---

### ADR-013: Local Curated Editorial Category Photography Over External Stock Hotlinks
- **Context:** The `twiggy_genie_v1` dataset contains 120 restaurants and 3,000 dishes without food photo URLs, and external hotlinks (`unsplash`, CDN URLs) can fail offline, break under CSP/proxy rules, or look mismatched.
- **Selected Approach:** Generate and commit lightweight local category photography (`apps/web/public/images/{hero-spread,cat-biryani,cat-south-indian,cat-dessert}.jpg`) mapped deterministically by cuisine in `apps/web/src/lib/cuisineMedia.ts`, paired with honest UI copy framing imagery as illustrative editorial category photography rather than authentic restaurant photos.
- **Reasoning:** Guarantees zero broken `<img>` tags in offline/sandboxed Playwright CI, preserves fast local load times, and upholds truthfulness rules (never claiming stock art is an actual restaurant's kitchen photo).
- **Approval Status:** Implemented & Verified in Phase 4.


---

### ADR-014: Dual Web Speech + Server-Side Groq Whisper STT with Mandatory Editable Review
- **Context:** Browser voice input needed to support Hinglish/English without exposing `GROQ_API_KEY` in React or trusting noisy speech transcripts with automatic checkout.
- **Selected Approach:** Primary zero-cost browser `SpeechRecognition` (`en-IN`/`hi-IN`) with `MediaRecorder` fallback posting raw binary audio (`4 MB` / `35s` limit, strict MIME allowlist, zero disk/DB storage) to authenticated `POST /api/voice/transcribe` (Groq `whisper-large-v3-turbo`). All transcripts land in the editable composer textarea cleanly without auto-submission, and `SpeechSynthesis` TTS runs through `sanitizeTextForSpeech()`.
- **Approval Status:** Implemented & Verified in Phase 6 (`f206a3d`, `voice_hinglish.test.ts` `3/3`).

---

### ADR-015: Collaborative Group Ordering via Isolated Guest Cookies, SSE Sync & Existing `Order` Core
- **Context:** Friends joining a group food order need independent diet/allergen safety rules without sharing the host's JWT or duplicating Twiggy's order simulator.
- **Selected Approach:** `POST /api/groups/join/:token/guest` creates an isolated ephemeral `User` + `GroupMember` (`PARTICIPANT`) and sets its own `HttpOnly` `twiggy_session` cookie through the Next.js BFF. Personal items enforce the owner's safety profile while `isShared` items check *all* group members; SSE (`GET /api/groups/:id/stream`) notifies clients to refresh authoritative PostgreSQL state; host-only atomic checkout converts `GroupCartItem`s into a standard `Order` (`ORD-*`) enforcing single-use confirmation and `> ₹2,000` 2-stage approval.
- **Approval Status:** Implemented & Verified in Phase 6 (`b8e7b07`, `groups.test.ts` `2/2`, 2-browser Playwright SSE E2E).

---

### ADR-016: Cached Open-Meteo Context Heuristic Bounded Strictly Under Safety Guardrails
- **Context:** Time-of-day and live weather hints improve food discovery without breaking offline runs or relaxing dietary/allergen safety.
- **Selected Approach:** `GET /api/recommendations/context` classifies 5 `Asia/Kolkata` meal slots and queries free `api.open-meteo.com` (3s timeout, 15-min per-city cache, `{ status: "unavailable" }` fallback without fabricating weather). Dish suggestions always execute `searchDishes(..., userId)` so stored diet, declared allergens, open restaurants, and budgets take strict precedence.
- **Approval Status:** Implemented & Verified in Phase 6 (`context_playground.test.ts` `3/3`).
