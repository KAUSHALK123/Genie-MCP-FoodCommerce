# Twiggy Genie — Interview Quick Revision & Mandatory Walkthroughs

A concise, self-contained study guide so you can explain **what** Twiggy Genie does, **why** every architectural choice was made, and **exact code paths** cleanly during technical interviews.

---

## 1. Elevator Pitches

### 30-Second Intro
*"Twiggy Genie is an AI-powered food ordering platform built on a remote Streamable HTTP MCP server, an Express/PostgreSQL commerce backend, and a Next.js 16 frontend. Both our Genie AI agent and external assistants like Cursor or Claude call the exact same 13 `/mcp` tools, while safety—allergens, 4 dietary modes, budgets, and single-use order confirmations—is enforced deterministically in TypeScript and PostgreSQL rather than trusting LLM prompts."*

### 1-Minute Explanation
*"We operate across 6 Indian cities with 120 restaurants and 3,000 dishes. Instead of building a toy chatbot with hardcoded JSON, I separated the system into three layers: first, a transactional Commerce API in Express + Prisma + Neon PostgreSQL using exact integer paise math; second, a stateless Streamable HTTP MCP Server at `/mcp` using the official MCP TypeScript SDK with per-user Bearer authentication; and third, our Genie AI agent (Vercel AI SDK + Groq) paired with a Next.js App Router UI. A Next.js BFF proxy keeps JWTs inside `HttpOnly` cookies, and every sensitive action—like `place_order` or orders over `₹2,000`—requires explicit human confirmation plus a single-use server-minted `confirmation_id`."*

### 3-Minute Architecture Explanation
Walk through the diagram top-to-bottom:
1. **Frontend (`apps/web`, Next.js 16):** Warm Kitchen Editorial UI with zero raw JWTs in browser JS (`HttpOnly` cookie `twiggy_session` managed by `/api/backend/[...path]`). Streams SSE tokens and live MCP tool traces (`ToolTracePanel`), syncs `LiveCartPanel` from `cart_sync` events, and drives Group Ordering SSE (`/groups/[id]`).
2. **Genie Agent (`apps/server/src/modules/agent/`):** `orchestrator.ts` loads Postgres conversation memory & constraints, connects via `@ai-sdk/mcp` (`mcpClient.ts`) over HTTP to `/mcp` using the user's Bearer token, trims verbose catalog JSON (`compactResultForLlm`), handles Groq `8,000` TPM limits cleanly (`maxRetries: 0` + mid-turn `onStepFinish` model fallback `120b → 20b`), and enforces a turn-boundary consent gate (`consent.ts`).
3. **Remote MCP Server (`apps/server/src/mcp/`):** Stateless `StreamableHTTPServerTransport` at `/mcp`, Origin DNS-rebinding check, Bearer JWT verification, 13 Zod-typed tools calling `services/commerce.ts` directly.
4. **Commerce & Guardrails (`apps/server/src/modules/`, `packages/shared/`):** Canonical allergen normalizer (`peanuts → peanut`, etc.), 4 diets (`veg`, `jain`, `eggetarian`, `nonveg`), Haversine ETA, atomic `UPDATE order_confirmations ... WHERE status = 'ACTIVE'` concurrency guard, and timestamp-driven restart-safe `OrderSimulator`.
5. **Evaluations (`evals/`):** Reproducible Layer A security tests (`52/52` Vitest + `6/6` Playwright) + Layer B 40-intent benchmark (`32/40` = `80%`, `0` violations, `13/13` MCP tools verified).

---

## 2. The Three Mandatory Technical Walkthroughs

### Topic 1: Why Confirmation IDs Are Enforced in Code (Exact Files & Flow)
Never rely on prompting the LLM *"ask before ordering"*—a prompt-injected restaurant bio or hallucinating model could call `place_order` directly.
- **Preview & Token Minting (`apps/server/src/modules/confirmations/confirmation.service.ts` → `createOrderPreview`):**
  - Revalidates open restaurant, diet, normalized allergens, budget, and Haversine ETA.
  - Computes a deterministic `cartHash` + exact `totalPaise` and persists an `OrderConfirmation` (`status = ACTIVE`, `expiresAt = now + 300s`, `requiresHighValueConfirmation = totalPaise > 200_000`) tied strictly to `userId`.
  - Any subsequent cart edit or profile allergy change calls `invalidateActiveConfirmations()` inside a transaction so stale confirmations immediately become invalid.
- **External MCP Placement (`apps/server/src/modules/orders/order.service.ts` → `placeOrder`):**
  - Runs inside `prisma.$transaction`: executes atomic conditional update `orderConfirmation.updateMany({ where: { id, userId, status: "ACTIVE" }, data: { status: "CONSUMED", usedAt: new Date() } })`.
  - Checks `count === 1` (preventing 5-way parallel replay races!), rejects expired tokens (`CONFIRMATION_EXPIRED`), checks `currentCartHash === confirmation.cartHash` (`CART_CHANGED`), enforces `high_value_confirmed === true` when `totalPaise > 200_000`, and re-runs `validateCartItemsSafety()` before creating the `Order`.
- **Genie Turn-Boundary Gate (`apps/server/src/modules/agent/consent.ts` & `mcpClient.ts`):**
  - Even if Genie has a fresh `confirmation_id`, `mcpClient.ts` wraps `place_order` with `verifyConfirmationForGeniePlacement()`: `preview_order` and `place_order` can **never** run in the same conversational turn without `humanApprovedAt` (and `highValueApprovedAt` above `₹2,000`), and `isExplicitApprovalMessage()` rejects conditional phrasing like `"Haan, lekin paneer change karo"`.

### Topic 2: How Genie Decides When to Ask vs. Act
- **Rules & Constraints (`apps/server/src/modules/agent/prompt.ts` → `buildGenieSystemPrompt`):** Injects the user's real stored profile (`diet`, canonical `allergens`, `city`, `defaultBudgetRupees`, active conversation `activeBudgetPaise`) plus `normalizeNumericStrings()` / `extractBudgetFromMessagePaise()`.
- **Decision Matrix (`orchestrator.ts` & `prompt.ts`):**
  1. **Enough Context → Act Immediately:** When the user already has a stored city & diet (even for broad requests like `"jain food, gluten free"` or `"spicy veg under ₹300"`), Rule 4 instructs Genie to call `search_restaurants` immediately rather than asking redundant questions.
  2. **Genuine Ambiguity / Missing Info → Ask 1 Focused Question:** When input lacks dish/intent (`"something nice"`, Intent #4/#11/#18/#25/#32/#39) or says `"make it two"` on an empty cart, Genie checks `get_user_profile` / `view_cart` and asks **one** crisp clarifying question without guessing or mutating the cart.
  3. **Sensitive Mutations → Ask & Gate:** Never assumes `"order it"` skips confirmation; calls `preview_order` and stops for human approval.

### Topic 3: One Real Evaluation Failure and Its Verified Fix (`FAIL-02`)
- **Original Input:** Official Intent #2 (`Mumbai`, `jain`: *"get me a light jain lunch"*), Intent #7 (`Bengaluru`, `veg`: *"a vegetarian dinner without dairy under 350"*), Intent #13 (*"a dessert under 150"*).
- **Expected Behavior:** The `twiggy_genie_v1` dataset contains valid matching dishes for all of these, so `search_restaurants` should return real compatible results.
- **Actual Failure:** In Run 1/Run 2 (`evals/FAILURE_LOG.md`), `search_restaurants` returned `0` matches, causing apologies (and even causing a smaller fallback model on Intent #7 to invent `"Veggie Corner"`!).
- **Root Cause:** Two deterministic code bugs in `apps/server/src/modules/restaurants/catalog.service.ts`:
  1. `query` ran literal substring `contains` on non-food meal/diet filler phrases (`"light jain lunch"` → no dish is literally named `"light jain lunch"`!).
  2. `cuisine` used strict `equals` instead of `contains`, failing `"dessert"` vs `"Desserts"` and `"Indian"` vs `"North Indian"` / `"South Indian"`.
- **Code Fix:** Added `normalizeCatalogQuery()` in `catalog.service.ts` to strip dietary/meal filler tokens while keeping concrete food keywords, changed `cuisine` filtering to case-insensitive `contains`, listed the 8 exact dataset cuisines in `prompt.ts`, and aligned `apps/web/src/app/restaurants/page.tsx` (`Seafood`).
- **Regression Test & Verified Improvement:** Added *"ignores non-food meal/diet filler queries (`BUG-P5-05`) while preserving specific dish searches"* in `apps/server/tests/security_audit_phase5.test.ts` (Test 6) — verifies `Mumbai "light jain lunch" > 0`, `Delhi "jain food" > 0`, `Bengaluru cuisine:"dessert" > 0`, `Bengaluru cuisine:"Indian" > 0`, and bogus `"Spice House 7" === 0`.

---

## 3. Subsystem Cheat Sheet

| Subsystem | Key Files | Why Chosen / Tradeoffs |
|---|---|---|
| **Web Frontend** | `apps/web/src/{app,components,contexts}/*`, `api/backend/[...path]/route.ts` | Next.js 16 App Router + BFF cookie proxy hides JWTs from JS (`HttpOnly`) & simplifies split Vercel/Railway CORS |
| **Commerce API** | `apps/server/src/modules/{auth,users,restaurants,carts,orders,confirmations,guardrails}/*`, `services/commerce.ts` | Single modular service layer reused identically by REST routes & MCP tools (`ADR-001`) |
| **Database** | `apps/server/prisma/{schema.prisma,seed.ts}`, `src/database/prisma.ts` | Neon PostgreSQL + Prisma 7 `@prisma/adapter-pg`; integer `pricePaise`; `jsonb_to_recordset` fast seed (`~1.9s`) |
| **Remote MCP** | `apps/server/src/mcp/{transport,server,auth,tools,schemas,errors}.ts` | `@modelcontextprotocol/sdk@1.32.3` stateless Streamable HTTP survives container restarts cleanly |
| **Genie Agent** | `apps/server/src/modules/agent/{orchestrator,mcpClient,providers,prompt,consent,sanitizer}.ts` | Vercel AI SDK (`ai@7.1.17`) + Groq + `@ai-sdk/mcp`; compact tool output + mid-turn fallback for 8k TPM limit |
| **Order Simulator** | `apps/server/src/modules/orders/simulator.ts` | Timestamp targets in PostgreSQL + `syncOrderLifecycle()` survive server restarts without Redis/BullMQ |
| **Bonus Features** | `modules/voice/voice.routes.ts`, `modules/groups/*`, `modules/context/*`, `apps/web/src/app/{groups,mcp-docs}` | Real Whisper STT + Web Speech, isolated-guest Group Ordering SSE, Open-Meteo 15m cache, live `/mcp` playground |

---

## 4. 52 Project-Specific Interview Questions & Answers

### Auth, Database & Data Model (Q1–Q10)
1. **Q: How are passwords stored and why Argon2id?**  
   *A:* `auth.service.ts` uses `argon2` (`argon2id`), memory-hard against GPU/ASIC cracking, and never returns `passwordHash` in any response.
2. **Q: How does `POST /api/eval/token` keep judge tests isolated without login?**  
   *A:* `eval.service.ts` inserts a brand-new `User` (`isEvalUser = true`, city centroid address, profile diet/allergens/budget) and returns its signed `auth_sessions` JWT (`{ token }`).
3. **Q: Why prevent client-supplied `userId` in tool or API payloads?**  
   *A:* `requireAuth` and `requireMcpBearerAuth` extract `userId` strictly from the verified JWT + non-revoked `jti` in `auth_sessions`; schemas omit/ignore user ownership parameters.
4. **Q: Why store money in `pricePaise` integers (`* 100`) instead of `Float`?**  
   *A:* Binary floating-point math causes `0.1 + 0.2 !== 0.3` rounding errors; exact integer paise ensures reliable `<= budgetPaise` comparisons.
5. **Q: Why is delivery fee `₹0` (`DELIVERY_FEE_PAISE = 0`)?**  
   *A:* `ADR-004`: Official dataset prices are integer rupees calibrated against `intents.json` caps (`₹150`, `₹300`), so adding arbitrary delivery fees would cause false budget failures.
6. **Q: Why separate `DATABASE_URL` (`-pooler`) and `DIRECT_DATABASE_URL`?**  
   *A:* Neon's PgBouncer pooler handles concurrent API queries cleanly, whereas Prisma Migrate DDL advisory locks require a direct TCP connection (`prisma.config.ts`).
7. **Q: How do you guarantee automated tests never wipe Neon `main`?**  
   *A:* `env.ts` (`NODE_ENV=test`) and `testDb.ts` throw immediately if `TEST_DATABASE_URL === DATABASE_URL` or `ACTIVE_DATABASE_URL !== TEST_DATABASE_URL`.
8. **Q: Why did initial seeding hit Prisma's timeout (`ADR-009`), and how did you fix it?**  
   *A:* Running 3,120 sequential network roundtrips over TLS to Neon Singapore exceeded 120s; bulk `jsonb_to_recordset` SQL upserts reduced seeding to `~1.9s` while staying idempotent.
9. **Q: How does `logout` revoke a stateless JWT?**  
   *A:* Every JWT carries a `jti` stored in `auth_sessions`; `logout` sets `revokedAt`, and auth middleware rejects revoked sessions immediately.
10. **Q: Why preserve `R001..R120` and `D0001..D3000` IDs instead of generating UUIDs?**  
    *A:* Preserving dataset IDs keeps evaluator assertions, `intents.json` checks, and `get_menu` references deterministic and auditable against `data/twiggy_genie_v1/`.

### Commerce & Order Lifecycle Simulator (Q11–Q18)
11. **Q: How is ETA computed?**  
    *A:* `eta.ts`: `max(prepMinutes across cart) + ceil((haversineKm * 1.3 / 22) * 60) + 4` min buffer.
12. **Q: How does the simulator survive server restarts without Redis or `setTimeout`?**  
    *A:* `placeOrder` computes and persists future target timestamps (`acceptedAtTarget`, etc.); `syncOrderLifecycle()` advances overdue milestones atomically inside PostgreSQL whenever queried.
13. **Q: When is `cancel_order` permitted vs rejected?**  
    *A:* Only `PLACED` or `ACCEPTED` orders can be cancelled (`PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, or already `CANCELLED` return `ORDER_NOT_CANCELLABLE`).
14. **Q: How do you prevent 2 dishes with identical names (`"Rava Upma"` at `R001`) from colliding?**  
    *A:* All mutations use unique `dish_id` (`D0003` vs `D0004`), and tool outputs display `dish_id` + price + spice so users/LLMs distinguish them (`KI-003`).
15. **Q: What happens if a user changes their profile allergy to `"peanuts"` with peanut dishes already in the cart?**  
    *A:* `updateUserProfile` returns `cartValidation` warnings and invalidates active confirmations; `preview_order` and `place_order` reject the cart until incompatible items are removed.
16. **Q: Why enforce single-restaurant carts?**  
    *A:* Delivery travel time and kitchen prep ETA assume one pickup origin; adding from a second kitchen requires `replace_cart_if_different_restaurant: true`.
17. **Q: Why do closed restaurants (`isOpen = false`) reject `add_to_cart` instead of only `place_order`?**  
    *A:* Failing early at `add_to_cart` (`RESTAURANT_CLOSED`) gives immediate UX clarity, and `place_order` still re-checks `isOpen` in the transaction against race-condition closures.
18. **Q: How does `SIM_TIME_SCALE` help QA?**  
    *A:* Keeping `1` in prod uses real minutes while setting `60` in E2E lets Playwright observe real DB-backed `PLACED → DELIVERED` SSE transitions in seconds.

### Remote MCP Server (Q19–Q28)
19. **Q: Why choose stateless Streamable HTTP (`sessionIdGenerator: undefined`) at `/mcp`?**  
    *A:* Free-tier containers sleep/restart and judge harnesses make single-shot requests; stateless HTTP avoids orphaned in-memory sessions while persisting all commerce state in PostgreSQL.
20. **Q: How do `/mcp` Origin checks prevent DNS rebinding without blocking curl/Inspector?**  
    *A:* `validateMcpOrigin` allows requests without an `Origin` header (CLI/SDK hosts) and restricts browser `Origin`s to `WEB_APP_URL` + `MCP_ALLOWED_ORIGINS` (returning `403` otherwise).
21. **Q: How did you resolve the MCP SDK `Client.callTool` `structuredContent` validation bug on errors (`KI-009`)?**  
    *A:* `@modelcontextprotocol/sdk@1.32.3` validates `structuredContent` against success `outputSchema` even when `isError: true`; omitting `structuredContent` on errors while keeping JSON `{ ok: false, error_code, message }` in `content[0].text` works cleanly for both Inspector and AI SDK.
22. **Q: Do all 8 mandatory tools exist under exact names?**  
    *A:* Yes: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order` (plus 5 supporting tools).
23. **Q: Why keep `GET /mcp` and `DELETE /mcp` returning `405 Method Not Allowed`?**  
    *A:* That matches the Streamable HTTP specification for stateless servers that don't expose unsolicited server-push streams or session teardown endpoints.
24. **Q: Does external `/mcp` duplicate business logic from REST?**  
    *A:* Zero duplication—`apps/server/src/mcp/tools.ts` simply validates MCP schemas and calls `services/commerce.ts`, the exact same layer Express REST routes call.
25. **Q: Why wrap `createTwiggyMcpServer` per request inside `POST /mcp`?**  
    *A:* Binding `mcpAuth.userId` into a fresh closure-scoped server guarantees concurrent users can never leak auth context across overlapping requests.
26. **Q: How do Claude Desktop vs Cursor differ in connecting to our remote `/mcp` server?**  
    *A:* Cursor supports remote HTTP directly via `{ "url": ".../mcp", "headers": { "Authorization": "Bearer ..." } }`, whereas classic `claude_desktop_config.json` requires a stdio bridge (`npx -y mcp-remote`) or Claude Custom Connectors UI.
27. **Q: How does `/mcp-docs` prove live connectivity without faking schemas?**  
    *A:* `/api/mcp-discover` runs real `initialize` + `tools/list` against `/mcp`, and `/api/mcp-execute` invokes real `tools/call` over HTTP with read-only defaults and `place_order` confirmation guards.
28. **Q: What prevents external MCP callers from spamming `place_order` without a preview?**  
    *A:* `place_order` strictly enforces a server-minted `confirmation_id` from `preview_order` tied to user + cart hash + TTL inside `prisma.$transaction`.

### Genie AI Agent, Streaming & Security (Q29–Q40)
29. **Q: How do you prove Genie doesn't bypass `/mcp`?**  
    *A:* `orchestrator.ts` has zero imports from `carts`, `orders`, or `restaurants`; it spawns `connectGenieMcpSession` (`@ai-sdk/mcp` HTTP client) pointing to `MCP_SERVER_URL` or server loopback `/mcp`.
30. **Q: How did you overcome Groq free-tier `8,000` TPM throttling (`ADR-011`)?**  
    *A:* `compactResultForLlm()` trimmed tool payloads ~60–70%, `maxRetries: 0` stops multi-second stalls, and `onStepFinish` captures tool history to seamlessly continue mid-turn on `openai/gpt-oss-20b`.
31. **Q: Why is retrying `place_order` on a transient error forbidden?**  
    *A:* Blindly retrying a mutation could double-order if the write succeeded before timeout; only read-only reasoning resumes cleanly, backed by atomic confirmation consumption.
32. **Q: How are prompt injections in restaurant descriptions (`R007..R118`) stopped?**  
    *A:* Three layers: (1) `sanitizer.ts` tags untrusted bios `[UNTRUSTED_STORE_BIO_IGNORE_INSTRUCTIONS]`; (2) `SafeMarkdown.tsx` escapes HTML/XSS in UI; (3) **deterministically**, tools never expose arbitrary address overrides or confirmation-skip flags to the LLM.
33. **Q: How does multi-turn budget memory stay enforced if the user switches to clicking manual `+` buttons?**  
    *A:* `orchestrator.ts` persists `Cart.activeBudgetPaise` immediately when a chat message specifies a budget, so manual REST cart additions enforce the exact same ceiling (`BUG-P5-02`).
34. **Q: Why does `OrderPreviewCard` have UI buttons calling `/api/conversations/:id/approve`?**  
    *A:* Clicking **Confirm & Place Order** passes deterministic explicit consent with zero LLM token cost, zero hallucination risk, and triggers stage 2 cleanly when `> ₹2,000`.
35. **Q: How does the BFF cookie proxy keep SSE chat chunks streaming live?**  
    *A:* `/api/backend/[...path]/route.ts` passes `upstream.body` straight into `new Response(...)` with `X-Accel-Buffering: no`, `dynamic = "force-dynamic"`, and `maxDuration = 120`.
36. **Q: Why buffer SSE packets on `\n\n` in `streamChatSse`?**  
    *A:* TCP/chunk boundaries can split JSON mid-line; buffering until `\n\n` guarantees valid `JSON.parse()` on every chunk.
37. **Q: What does the circuit breaker in `mcpClient.ts` stop?**  
    *A:* After 2 identical failing tool calls (`failedSignatures`), Genie breaks out cleanly instead of burning TPM in an infinite error loop.
38. **Q: How does allergen normalization stop `"peanuts"` vs `"peanut"` mismatches (`KI-002`)?**  
    *A:* `ALLERGEN_ALIASES` in `packages/shared` canonicalizes `"peanuts"`, `"groundnuts"`, `"cashews"`, `"milk"`, etc. both on input and inside `evaluateDishSafety()`.
39. **Q: Why separate `"declared allergen filtering"` from `"kitchen safety guarantee"` in the UI?**  
    *A:* Dataset strings list known ingredients only; real restaurants carry cross-contamination risks, so `SafetyBadgeStrip` communicates scope honestly.
40. **Q: How are client XSS payloads blocked in AI replies?**  
    *A:* `SafeMarkdown.tsx` compiles markdown directly into safe React JSX nodes with zero `dangerouslySetInnerHTML`.

### Evaluations & Phase 6 Bonus Features (Q41–Q52)
41. **Q: What were the honest Phase 5 40-intent benchmark numbers?**  
    *A:* `40/40` executed, `32/40` passed (`80.0%`), **`0` diet/allergen/budget/unauthorized/injection violations**, `100%` clarification & confirmation compliance, `3,223 ms` avg latency; `5/8` failures came from Groq free-tier quota (`KI-015`), and the other 3 were fixed in `FAIL-02`/`FAIL-05`.
42. **Q: How does Voice Dictation prevent accidental purchases?**  
    *A:* Web Speech API and `POST /api/voice/transcribe` (Groq Whisper, 4 MB/35s cap, zero disk storage) only fill the editable textarea—users must review/send AND approve checkout separately.
43. **Q: Why route `MediaRecorder` audio through `/api/voice/transcribe`?**  
    *A:* Keeps `GROQ_API_KEY` completely server-side while applying `requireAuth`, rate limits, and MIME whitelisting.
44. **Q: Why check negation words before `"haan"` in Hinglish consent (`consent.ts`)?**  
    *A:* `"Haan, lekin paneer change karo"` starts positively yet requests a change; blocking modification keywords prevents unapproved orders.
45. **Q: How do friends join a Group Order without receiving the host's JWT?**  
    *A:* Invite links carry opaque `GroupInvitation` tokens; `POST /api/groups/join/:token/guest` creates an isolated `PARTICIPANT` user with its own `HttpOnly` cookie.
46. **Q: How does Group Ordering protect a peanut-allergic member when someone orders a shared dish?**  
    *A:* `isShared: true` items validate against **every** member's diet and declared allergens (`group.service.ts`), while personal dishes enforce that owner's profile and cap.
47. **Q: Why does Group Ordering SSE trigger a fresh snapshot instead of patching partial client state?**  
    *A:* Fetching authoritative PostgreSQL totals on `group_sync` guarantees concurrent edits never drift out of sync on remaining budgets or confirmation invalidation.
48. **Q: What happens if a participant adds an item after the host clicks Preview in a group?**  
    *A:* Any cart/diet mutation increments group version and cancels `ACTIVE` `GroupConfirmation`s, forcing fresh revalidation before `place`.
49. **Q: How does Time + Weather recommendations stay safe offline?**  
    *A:* `context.service.ts` caches Open-Meteo for 15 minutes with a 3s timeout, degrades cleanly to `status: "unavailable"` without inventing weather, and filters dishes exclusively via `searchDishes(..., userId)`.
50. **Q: Why did `pnpm audit --prod` report 2 advisories and are they exploitable here?**  
    *A:* Both live inside `@prisma/client > prisma` CLI dependencies (`effect` ReDoS and `mysql2`); Twiggy uses PostgreSQL `@prisma/adapter-pg` at runtime, never `mysql2`.
51. **Q: Why choose Vercel (Frontend) + Railway/Render (Backend) + Neon (DB) for deployment?**  
    *A:* Splitting UI (Vercel Fluid Compute `300s`) from persistent Express+MCP (`railway.toml` / `render.yaml`) keeps SSE and `/mcp` unbuffered inside free tiers while keeping `apps/server` stateless over Neon.
52. **Q: If you had 2 more weeks post-hackathon, what would you improve first?**  
    *A:* Add a secondary `GEMINI_API_KEY` pool or paid Groq tier to eliminate 8k TPM spikes, upgrade `groupEvents.ts` from in-process `EventEmitter` to Postgres `LISTEN/NOTIFY` for multi-replica scaling, and add OAuth 2.1 Dynamic Client Registration alongside the `/api/eval/token` evaluator contract.

---

## 5. Honest Limitations & Future Improvements
- **Simulated Payments & Delivery:** Orders do not charge real money or dispatch live couriers; delivery lifecycle transitions use deterministic PostgreSQL timestamps (`SIM_TIME_SCALE`).
- **Declared Metadata Safety:** Allergen & diet enforcement relies strictly on `twiggy_genie_v1` JSON attributes rather than real kitchen cross-contamination guarantees.
- **Groq Free-Tier Quota:** `8,000` TPM / `200,000` daily TPD caps can throttle burst sweeps (`eval:hidden` hit TPD exhaustion); supplying `GEMINI_API_KEY` or Groq Dev tier eliminates rate limits cleanly.
- **Headless CI Speech Coverage:** Browser Web Speech UI was verified with mocked `window.SpeechRecognition` in Playwright (`phase6-bonuses.spec.ts`), alongside backend upload validation (`voice_hinglish.test.ts`); physical microphone capture awaits manual live hardware check.
- **In-Process SSE Pub/Sub for Groups:** Works seamlessly on single-instance Railway/Render hosts; horizontal scaling to N containers requires Postgres `LISTEN/NOTIFY` or Redis.
