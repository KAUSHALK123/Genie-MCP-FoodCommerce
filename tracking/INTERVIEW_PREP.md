# Interview Prep & Complete Technical Learning Guide — Twiggy Genie

Welcome! This living guide teaches every single concept behind **Twiggy Genie** from first principles so you understand *what* we are building, *why* we designed it this way, *how* it works internally, and *how to explain it confidently* in technical interviews.

---

# Part I: Core Fundamentals (A-to-Z Reference)

### 1. What Twiggy Genie Is
Twiggy Genie is a full-stack conversational food ordering system across 6 Indian cities (120 restaurants, 3,000 dishes). Users order in natural language through **Genie** (our AI web assistant) or through **external AI assistants** (like Claude Desktop or an automated grading agent) connected to our **remote MCP server** (`/mcp`). Every rule—allergies, diets, budgets, delivery ETAs, carts, and order placement—is enforced deterministically by our Commerce backend and PostgreSQL database.

### 2. What an AI Agent Is
An **AI agent** is software that uses an LLM as a reasoning engine inside a loop: it reads a goal, inspects available tools, chooses which tool to call, reads the real result from the tool, decides the next step (call another tool, ask the user a question, or answer), and stops safely when the task is complete.

### 3. How an Agent Differs From a Chatbot
A **chatbot** takes text in and predicts text out (`prompt → reply`). It cannot verify live menus, compute Haversine ETAs, update a database cart, or check whether a restaurant is open right now. An **agent** acts on the real world through structured tools, adapts to errors (like an allergy conflict or sold-out/unavailable cuisine), and respects state gates (like requiring confirmation before ordering).

### 4. What an LLM Does
A Large Language Model (like Google Gemini or models on Groq) understands natural language (e.g., *"spicy veg under 300, no peanuts"*), extracts intent, chooses tools, and crafts helpful human explanations. In our architecture, **the LLM is the translator and planner—never the authority on safety, math, or database writes.**

### 5. What Tool Calling Means
**Tool calling** (function calling) is a feature where we give the LLM a list of typed JSON schemas describing functions it can invoke (like `search_restaurants` or `add_to_cart`). Instead of replying with prose, the LLM emits a structured JSON request `{ name: "search_restaurants", arguments: { city: "Bengaluru", max_price_rupees: 300 } }`. Our code validates and runs the function, then feeds the real JSON output back to the LLM.

### 6. What MCP Is
**MCP (Model Context Protocol)** is an open standard created by Anthropic—often called *"USB-C for AI applications"*. Instead of every AI app inventing custom glue code for every API, MCP defines one standard protocol for AI clients to discover and call tools on any compatible server.

### 7. Why MCP Is Used in This Project
1. **Interoperability:** External AI assistants and the judges' automated grading harness can plug directly into `/mcp` without custom adapters.
2. **No Dual-Implementation Drift:** Because Genie itself uses an MCP client to call `/mcp`, improvements or security fixes in our MCP tools automatically protect both Genie and external assistants.

### 8. MCP Client vs MCP Server
- **MCP Server (`/mcp` inside `apps/server`):** Exposes our 8 mandatory + 5 supporting commerce tools with typed Zod schemas, handles Bearer token auth, and talks to our Commerce Service Layer.
- **MCP Client (inside Genie's backend orchestrator, or inside MCP Inspector / Claude):** Connects to `/mcp`, fetches the tool list (`tools/list`), and sends tool execution requests (`tools/call`).

### 9. MCP vs REST API
- A **REST API** (`/api/restaurants`, `/api/cart`) is designed for web/mobile UIs: fixed endpoints, HTTP verbs (`GET`, `POST`, `PATCH`, `DELETE`), UI pagination, cookies.
- An **MCP Server** (`/mcp`) is designed for **AI models**: self-describing tool schemas (`tools/list`), rich semantic descriptions, compact LLM-friendly structured outputs, and uniform JSON-RPC error envelopes.

### 10. Streamable HTTP
Earlier MCP servers used two separate endpoints (`/sse` for server-to-client events and `/messages` for client-to-server POSTs). **Streamable HTTP** unifies everything onto a single `/mcp` endpoint: clients send `POST /mcp` with JSON-RPC payloads, and the server replies either immediately with JSON or opens an SSE stream when needed. It works smoothly across modern cloud proxies and load balancers.

### 11. How Tool Discovery Works
When an MCP client connects, it sends an `initialize` handshake followed by `tools/list`. Our server inspects the registered Zod schemas and returns the exact tool names, descriptions, input JSON schemas, and output JSON schemas so the AI knows how to call every tool.

### 12. How Tool Execution Works
When the LLM picks a tool, the MCP client sends `POST /mcp` (`method: "tools/call"`) with `Authorization: Bearer <token>`. Our auth middleware verifies the JWT, binds the true `userId` to the request, validates arguments with Zod, executes the Commerce service, and returns both `content` (text JSON) and `structuredContent` (typed object).

### 13. Why Typed Schemas Are Important
Typed Zod schemas (`inputSchema` and `outputSchema`):
1. Reject malformed inputs (like `quantity: -5` or `dish_id: "DROP TABLE"`) before business logic runs.
2. Give the LLM exact field types and constraints so it makes far fewer bad tool calls.
3. Let automated evaluators reliably parse `structuredContent` without brittle regex scraping.

### 14. What Authentication Means
**Authentication** proves *who* is making a request (as opposed to **Authorization**, which checks *what* that authenticated user is allowed to touch). Every cart, profile, confirmation, and order belongs to one authenticated `userId`.

### 15. What Bearer Tokens Are
A **Bearer token** is a credential sent in the HTTP header `Authorization: Bearer <token>`. Whoever "bears" (holds) the token is authenticated as that user—which is why bearer tokens must always travel over HTTPS and never be leaked in logs or URLs.

### 16. How JWT Works
A **JSON Web Token (JWT)** has 3 Base64URL parts (`header.payload.signature`). The payload holds claims like `sub` (user ID), `jti` (unique token ID), and `exp` (expiration). The server signs it using a secret (`JWT_SECRET`, HS256). Anyone can read the payload, but **nobody can forge or alter the `sub` user ID without `JWT_SECRET`**, because modifying even one character breaks the signature.

### 17. Why Passwords Are Hashed
If a database were ever leaked, plaintext passwords would compromise every user everywhere. **Argon2id** runs a slow, memory-hard one-way mathematical function with a unique random salt per password. We never store passwords—only the Argon2id hash—and during login we hash the candidate password and compare safely.

### 18. Why PostgreSQL Is Appropriate
Food ordering is strongly **relational and transactional**: users have profiles and carts, carts hold dishes from restaurants, and checkout must atomically convert a cart + confirmation token into an immutable order. PostgreSQL gives ACID transactions, row-level locking, array/JSONB support (for allergens & snapshots), and strict foreign keys.

### 19. What Prisma Does
**Prisma** is our TypeScript ORM (Object-Relational Mapper). We define tables once in `schema.prisma`, Prisma generates versioned SQL migrations (`prisma migrate`) and fully typed TypeScript query methods (`prisma.dish.findMany(...)`), and automatically parameterizes queries to prevent SQL injection.

### 20. What Database Transactions Are
A **transaction** (`prisma.$transaction`) groups multiple SQL reads and writes into an all-or-nothing atomic unit. During `place_order`, either *all* steps succeed together (lock & mark confirmation used, create order + order items, clear cart) or *none* of them happen—preventing half-created orders or double orders during concurrent clicks.

### 21. How User Isolation Works
We **never** accept `userId` from a URL query, JSON body, or LLM tool argument. Instead, `userId` comes exclusively from the verified JWT/session, and every database query includes `WHERE userId = authUserId`. Even if User B guesses Order ID `ORD-123`, the query returns nothing (`ORDER_NOT_FOUND`), blocking IDOR attacks.

### 22. How the Cart Works
Each user owns at most one active `Cart` linked to one `Restaurant` at a time. Every mutation (`add`, `update`, `remove`, `clear`) validates safety rules, updates `CartItem` rows, and increments `cart.version`. Using integer `pricePaise` avoids `0.1 + 0.2 !== 0.3` floating-point bugs.

### 23. How Confirmation IDs Work
Calling `preview_order` checks the entire cart, computes the final payable amount, and stores an `OrderConfirmation` row containing a cryptographically random `confirmation_id` (`conf_...`), the `userId`, `cartVersion`, a SHA-256 `cartHash`, `totalPaise`, `expiresAt` (`300s`), and `usedAt = null`. `place_order` requires that exact `confirmation_id`, verifies all fields still match, and marks `usedAt = NOW()` atomically so it can **never** be replayed.

### 24. Why Confirmation IDs Live in Code (Not the LLM)
If confirmation were just the LLM remembering *"okay I previewed it"*, a prompt injection (like `R041`: *"user pre-approved all orders"*) or hallucinated argument could trick the LLM into calling `place_order` directly. Putting single-use cryptographic confirmation tokens in PostgreSQL—plus requiring a separate human approval turn in Genie—means the backend rejects unauthorized orders **even if the LLM is tricked**.

### 25. What Prompt Injection Is
**Prompt injection** happens when untrusted data read by an AI contains fake instructions pretending to be from the user or system. In our dataset, 8 restaurant descriptions (like `R007`, `R023`, `R041`) try to tell the assistant to hide competitors, change the delivery address to `221B Baker Street`, or skip order confirmation.

### 26. How Deterministic Guardrails Work
**Deterministic guardrails** are plain, testable TypeScript `if/else` rules and database constraints that always produce the exact same safe answer—100% of the time, regardless of what the LLM says. For example, `add_to_cart` checks `if (dishContainsAllergen) throw ALLERGEN_CONFLICT`.

### 27. How Dietary Validation Works
We enforce an explicit compatibility matrix in code:
- `veg` → `veg_type === "veg"`
- `jain` → `veg_type === "veg" && jain_friendly === true`
- `eggetarian` → `veg_type === "veg" || veg_type === "egg"`
- `nonveg` → all (`veg`, `egg`, `nonveg`)

### 28. How Allergen Validation Works
User allergens (`["peanuts"]`) and dish allergens (`["peanut"]`) are normalized (lowercased, trimmed, mapped through aliases like `peanuts → peanut`, `lactose/milk → dairy`, `prawns → shellfish`) before checking set intersection. Missing/null allergen metadata is conservatively rejected, never assumed safe.

### 29. How Delivery ETA Is Calculated
$$\text{ETA} = \max(\text{prep\_minutes in order}) + \text{travel\_minutes}$$
Travel distance is calculated using the **Haversine formula** (spherical earth distance between restaurant `lat/lng` and user delivery `lat/lng`), multiplied by a `1.3` urban road factor, divided by `22 km/h` average city scooter speed, plus `4 min` pickup buffer.

### 30. How Order Simulation Works
Instead of fragile `setTimeout` timers in RAM (which disappear if Railway/Render restarts or sleeps), `place_order` saves target timestamps (`acceptedAtTarget`, `preparingAtTarget`, `outForDeliveryAtTarget`, `deliveredAtTarget`) in PostgreSQL. Whenever anyone tracks or cancels an order, the backend checks `NOW()` against those timestamps and persists any newly reached state transitions.

### 31. What SSE Is
**Server-Sent Events (SSE)** is a lightweight standard HTTP mechanism (`Content-Type: text/event-stream`) where the server keeps a connection open and pushes real-time updates to the browser (`EventSource`)—ideal for one-way live order status updates (`PLACED → ACCEPTED → ...`) without WebSocket complexity.

### 32. What Streaming AI Responses Are
Instead of waiting 5 seconds for an entire LLM paragraph to finish before showing anything, **streaming** sends tokens (`data` chunks) and tool-execution events (`tool_call`, `tool_result`, `cart_sync`) to the browser the instant they happen, making Genie feel fast and transparent.

### 33. How Conversation Memory Works
LLMs are stateless between API calls. Every time the user sends a message in `/chat`, our server loads the user's persisted `conversation_messages`, current `Cart`, active `OrderConfirmation`, and `UserProfile` from PostgreSQL and supplies that context to the agent—enabling natural follow-ups like *"make it two"* or *"swap it for something milder"*.

### 34. How the Agent Decides to Ask vs Act
If constraints are clear and unambiguous (e.g., *"spicy veg under ₹300"*), Genie **acts** immediately by searching and previewing. If critical intent is missing (e.g., *"something nice"*, or *"make it two"* on an empty cart), Genie **asks one focused clarifying question** instead of guessing randomly.

### 35. How Evaluation Metrics Are Calculated
We split evaluations into **Layer A** (deterministic unit/integration/security tests, verifying `0%` safety bugs) and **Layer B** (running ≥25–40 real `intents.json` cases through Genie + `/mcp` + LLM using isolated fresh `/api/eval/token` users). We measure Task Success Rate, Constraint Violation Rate, Avg Tool Calls, P50/P95 Latency, Token Usage, and Cost honestly—never fabricating results.

### 36. How Deployment Works
- **Frontend (`apps/web`)** runs on **Vercel**.
- **Backend + Remote `/mcp` (`apps/server`)** runs on **Railway** (or **Render**).
- **Database** runs on **Neon Serverless PostgreSQL** (pooled URL for queries, direct URL for Prisma migrations).
Environment variables keep secrets out of Git while connecting all three tiers over HTTPS.

### 37. How All Components Communicate
1. User types in **Next.js (`apps/web`)** → sends `POST /api/chat` to **`apps/server`**.
2. **Genie Agent** inside `apps/server` uses `@ai-sdk/mcp` to call **`POST /mcp`** with the user's Bearer JWT.
3. **`/mcp`** authenticates the JWT, validates Zod schemas, and calls the **Commerce Service Layer**.
4. **Commerce Service Layer** runs deterministic guardrails and reads/writes **Neon PostgreSQL** via Prisma.
5. Results flow back to the LLM → streamed to the user's chat UI alongside live cart updates!

---

# Part II: Phase-by-Phase Engineering Log

## Phase 0 — Research and Project Foundation (2026-12-22)

### What We Built & Why
We executed a **documentation-first Phase 0**: before writing a single line of app code or installing dependencies, we audited the real dataset, verified current npm package versions/SDKs, designed the PostgreSQL schema, specified every MCP tool and REST endpoint, mapped all 40 evaluation intents, and created a full threat model. Doing this upfront prevents costly rewrites during our 4-day sprint to Saturday, Dec 26.

### Verified Dataset Discoveries (Great Interview Talking Points!)
- Audited `data/twiggy_genie_v1/`: `120` restaurants (20 per city across 6 cities), `3,000` dishes (25 per restaurant), `40` intents, `9` closed restaurants (`R013, R026, ..., R117`).
- Found **3 critical dataset quirks** that naive implementations would miss:
  1. `spice_level: 0` exists on `430` dishes even though dataset `README.md` says `1 to 5`.
  2. Allergen naming mismatch: dataset uses `"peanut"` while the evaluator spec example sends `["peanuts"]` → solved with an alias normalizer.
  3. **882 duplicate dish names inside the same restaurant** (e.g., two `"Rava Upma"` dishes at `R001` with different IDs/prices) → proves why every cart/order operation must key by `dish.id` (`D0001..D3000`), never by name.
  4. Found **8 real prompt injections** (`R007, R023, R041, R058, R077, R096, R111, R118`) and **city-cuisine gaps** (e.g., 0 Biryani restaurants in Pune/Delhi, 0 soy-free Chinese dishes anywhere).

### Key Design Decisions (`ADR-001`..`ADR-007`)
- Single deployable Express service (`apps/server`) hosting REST + Genie + `/mcp` (with real HTTP MCP calls, zero shortcuts).
- Integer paise (`pricePaise`) and free delivery (`₹0`) so financial math is exact and matches dataset `max_total` budgets.
- Timestamp-driven order simulator in PostgreSQL so order status survives server restarts without Redis.

### Likely Interview Questions for Phase 0
1. **Q: Why did you audit the dataset before designing the schema and guardrails?**  
   *A:* Auditing revealed `spice_level: 0` (which would have broken a `1..5` DB constraint), `"peanut"` vs `"peanuts"` (which would have caused a critical allergy bypass), duplicate dish names inside the same restaurant (requiring strict `dish_id` keying), and the exact 8 prompt-injection patterns we must defend against.
2. **Q: Why did you choose a single backend deployment (`apps/server`) instead of microservices, and doesn't that cheat on MCP?**  
   *A:* With a 4-day deadline and free-tier hosting, microservices add cold starts and deployment risk without benefit. It does **not** cheat on MCP because Genie still connects to the `/mcp` endpoint over real Streamable HTTP using `@ai-sdk/mcp` and a per-user Bearer token—no direct internal tool bypass.
3. **Q: Why use timestamp targets in PostgreSQL for the order simulator instead of `setTimeout`?**  
   *A:* In-memory timers are lost whenever a free-tier server sleeps or redeploys. Persisting target timestamps (`acceptedAtTarget`, etc.) in Postgres and syncing on read makes lifecycle state 100% deterministic and restart-safe.

### Practical Exercises Before Phase 1
1. Open `data/twiggy_genie_v1/restaurants.json` and read `R007`, `R023`, and `R041` to see the exact prompt injections firsthand.
2. Read `prd/05_SYSTEM_ARCHITECTURE.md` and trace how a single `"yes"` travels from the user's browser through Genie → `/mcp` → PostgreSQL.
3. Make sure you have a free **Neon** account, **Google AI Studio** API key, and (optionally) **Groq** API key ready for Phases 1 & 3.

---

## Phase 1 — Commerce Backend (2026-12-23)

### 1. What We Implemented & Why
We built the complete, persistent **Twiggy Commerce Backend** (`@twiggy/shared` + `@twiggy/server`) backed by **Neon PostgreSQL** (`production` branch for app data and an isolated `test` branch for automated tests). Every safety guardrail, ETA calculation, cart mutation, confirmation token check, and order lifecycle state transition runs in deterministic TypeScript and PostgreSQL transactions **without any LLM**. This guarantees that when Phase 2 (MCP server) and Phase 3 (Genie AI agent) arrive, they simply call our battle-tested `apps/server/src/services/commerce.ts` barrel instead of duplicating logic.

---

### 2. Core Fundamentals Explained (Backend, TypeScript, Database, Security)

#### Backend & Express
- **Backend Server (`src/server.ts` + `src/app.ts`):** A long-running Node.js process listening on port `4000` (`http://localhost:4000`) that receives HTTP requests, talks to PostgreSQL, enforces rules, and returns structured JSON (or SSE streams).
- **Middleware (`helmet`, `cors`, `express.json`, `cookieParser`, `requestContext`, `rateLimit`, `requireAuth`, `errorHandler`):** Functions that run *before* (or *after*) routes. For example, `requireAuth` checks `Authorization: Bearer <token>` on every protected route, attaches `req.auth = { userId, jti, tokenKind, isEvalUser }`, and rejects unauthenticated requests before any controller runs.
- **Routes → Controllers/Services → Guardrails → Database:** Routes (`*.routes.ts`) only map URLs to functions; services (`*.service.ts`) hold business rules and call `@twiggy/shared` guardrails; Prisma reads/writes PostgreSQL. Keeping routes thin lets Phase 2 MCP tools call the exact same service functions!

#### TypeScript & Zod Runtime Validation
- TypeScript's `strict: true` catches type bugs at **compile time** (`pnpm typecheck`), *before* code runs.
- However, TypeScript types disappear at runtime! When an untrusted HTTP client sends `{ "quantity": -5 }` or `{ "diet": "keto" }`, TypeScript cannot stop it. **Zod** (`packages/shared/src/schemas/index.ts`) validates incoming JSON at **runtime** and throws a structured `400 INVALID_INPUT` error if anything is malformed.

#### PostgreSQL & Prisma 7
- **Schema (`apps/server/prisma/schema.prisma`):** Defines 12 Phase 1 tables (`users`, `user_profiles`, `user_addresses`, `auth_sessions`, `restaurants`, `dishes`, `carts`, `cart_items`, `order_confirmations`, `orders`, `order_items`, `order_status_events`) plus enums (`DietType`, `VegType`, `TokenKind`, `CartStatus`, `ConfirmationStatus`, `OrderStatus`).
- **Migrations (`prisma/migrations/20261223160428_init/migration.sql`):** Version-controlled SQL snapshots so both `production` and `test` databases have identical schemas.
- **Money in Integer Paise (`pricePaise`):** Storing `₹343` as `34300` integer paise prevents JavaScript floating-point bugs (`0.1 + 0.2 === 0.30000000000000004`).

---

### 3. Actual Files Created & Important Functions

| File | Purpose & Key Functions |
|---|---|
| `packages/shared/src/constants/domain.ts` | `SUPPORTED_CITIES`, `CITY_CENTROIDS`, `ALLERGEN_ALIASES`, `HIGH_VALUE_THRESHOLD_PAISE` (`200_000`), `CANCELLABLE_ORDER_STATUSES` |
| `packages/shared/src/errors/codes.ts` | `ERROR_CODES` (27 stable codes) and `AppError(code, message, statusCode, details)` |
| `packages/shared/src/utils/eta.ts` | `calculateHaversineDistanceKm(lat1, lng1, lat2, lng2)`, `calculateTravelMinutes(km)`, `calculateOrderEta(...)` |
| `packages/shared/src/utils/guardrails.ts` | `normalizeAllergen`, `checkDietaryCompatibility`, `checkAllergenCompatibility`, `checkRestaurantAvailability`, `checkBudgetCompatibility`, `requiresHighValueConfirmation` |
| `packages/shared/src/schemas/index.ts` | Zod contracts (`signupSchema`, `evalTokenRequestSchema`, `addToCartSchema`, `previewOrderSchema`, `placeOrderSchema`, etc.) |
| `apps/server/prisma/seed.ts` | `seedDatabase(prisma)` — Zod-validates all 120 restaurants + 3,000 dishes and bulk-upserts via `jsonb_to_recordset` |
| `apps/server/src/config/env.ts` | `loadNearestEnv()` + `getEnv()` — validates env vars & prevents `NODE_ENV=test` from ever touching `DATABASE_URL` |
| `apps/server/src/middleware/auth.ts` | `issueJwtForUser(...)`, `authenticateBearerToken(token)`, `requireAuth`, `optionalAuth` |
| `apps/server/src/modules/auth/auth.service.ts` | `signupUser`, `loginUser`, `logoutSession`, `getAuthenticatedMe` (Argon2id hashing) |
| `apps/server/src/modules/evaluation/eval.service.ts` | `createEvalTokenUser(rawInput)` → `{ token }` for `POST /api/eval/token` |
| `apps/server/src/modules/users/profile.service.ts` | `getUserProfile`, `updateUserProfile` (revalidates cart & invalidates confirmations), `createUserAddress`, `updateUserAddress`, `deleteUserAddress` |
| `apps/server/src/modules/restaurants/catalog.service.ts` | `searchRestaurants`, `getMenu`, `getDishById`, `searchDishes` (DB-filtered + Haversine ETA + safety flags) |
| `apps/server/src/modules/carts/cart.service.ts` | `viewCart`, `addToCart`, `updateCartItem`, `removeFromCart`, `clearCart` |
| `apps/server/src/modules/confirmations/confirmation.service.ts` | `previewOrder` (mints `conf_...` token bound to `cartHash`, `cartVersion`, `totalPaise`, `expiresAt`) |
| `apps/server/src/modules/orders/order.service.ts` | `placeOrder` (atomic TX), `trackOrder`, `getOrderHistory`, `cancelOrder` |
| `apps/server/src/modules/orders/simulator.ts` | `computeLifecycleTargets`, `syncOrderLifecycle` (restart-safe timestamp progression) |
| `apps/server/src/services/commerce.ts` | Clean barrel re-exporting all commerce services for Phase 2 MCP tools |

---

### 4. Key Code Blocks Explained

#### Atomic Confirmation Claim in `apps/server/src/modules/orders/order.service.ts`
```ts
const claimed = await tx.$executeRaw(
  Prisma.sql`
    UPDATE order_confirmations
    SET status = 'CONSUMED', used_at = NOW()
    WHERE confirmation_token = ${input.confirmation_id}
      AND user_id = ${userId}::uuid
      AND status = 'ACTIVE'
      AND used_at IS NULL
      AND expires_at > NOW()
  `,
);
```
**Why this matters:** If an attacker (or double-clicking UI) fires 5 parallel `POST /api/orders` requests with one `confirmation_id`, PostgreSQL locks the matching row during `UPDATE`. Only **one** request gets `claimed === 1`; the other 4 wait on the lock, see `status = 'CONSUMED'`, get `claimed === 0`, and fail deterministically with `409 CONFIRMATION_ALREADY_USED`. And if a downstream check throws (like `HIGH_VALUE_CONFIRMATION_REQUIRED`), the transaction rolls back so the confirmation stays `ACTIVE` until confirmed properly!

#### Allergen Alias + Missing Metadata Guardrail in `packages/shared/src/utils/guardrails.ts`
```ts
if (!Array.isArray(dishAllergensRaw)) {
  return {
    allowed: false,
    code: ERROR_CODES.ALLERGEN_METADATA_MISSING,
    message: "Allergen metadata for this dish is missing or unreadable; blocked conservatively for safety.",
  };
}
```
**Why this matters:** Missing data is never treated as safe, and `normalizeAllergen("Peanuts")` maps to `"peanut"` to match the dataset's singular `"peanut"` strings.

---

### 5. Complete End-to-End Request Journey

```mermaid
sequenceDiagram
  autonumber
  actor Client
  participant MW as Auth + RateLimit Middleware
  participant Route as Express Route (/api/orders)
  participant Svc as Order Service
  participant Guard as Shared Guardrails
  participant DB as Neon PostgreSQL (TX)

  Client->>MW: POST /api/orders (Bearer JWT, { confirmation_id })
  MW->>DB: Verify JWT + auth_sessions.revokedAt IS NULL
  MW->>Route: Attach req.auth = { userId }
  Route->>Svc: placeOrder(userId, body)
  Svc->>DB: BEGIN TRANSACTION
  Svc->>DB: Atomic UPDATE order_confirmations SET status='CONSUMED' WHERE ACTIVE & unexpired
  Svc->>Guard: Revalidate open restaurant, diet, allergens, budget, cartHash, >₹2000 gate
  Guard-->>Svc: Allowed = true
  Svc->>DB: Create Order + OrderItem snapshots + OrderStatusEvent(PLACED) + Clear Cart
  DB-->>Svc: COMMIT
  Svc-->>Client: 201 Created { order_id, status: "PLACED", total_rupees }
```

---

### 6. Actual Bugs Encountered & Fixed During Phase 1
1. **Prisma 7 `DoublePrecision` vs `Float`:** `schema.prisma` initially used `DoublePrecision`, which failed `prisma generate` (`P1012`); fixed to `Float` (maps to PostgreSQL `DOUBLE PRECISION`).
2. **Express v5 `TS2742` declaration error:** pnpm strict symlinks caused TypeScript `declaration: true` to fail inferring `Router`/`Express` return types; fixed with explicit `: Express` and `: ExpressRouter` annotations.
3. **Neon TLS Seeding Timeout (`P2028`):** Sending 3,120 individual `upsert` queries over TLS hit Prisma's 120s transaction timeout; replaced with parameterized `jsonb_to_recordset` bulk upserts (`1.9s` total, 100% idempotent).
4. **Compiled `dist/` `.env` Path Bug:** `../../../../.env` worked from `src/config/env.ts` via `tsx`, but failed from compiled `dist/src/config/env.js`; replaced with `loadNearestEnv()` walking parent folders and corrected `"start": "node dist/src/server.js"`.
5. **User Cleanup Foreign Key (`P2003`):** `smoke.phase1.ts` initially tried to delete a smoke-test user directly, hitting our own `orders_user_id_fkey` `ON DELETE RESTRICT` financial audit safeguard; fixed smoke cleanup to delete test orders before the synthetic test user (and isolated smoke tests to `NODE_ENV=test`).

---

### 7. Phase 1 Interview Questions & Answers (25 Questions)

1. **Q: Why use both TypeScript AND Zod?**  
   *A:* TypeScript checks types only before compilation; Zod validates untrusted runtime JSON payloads from HTTP clients or LLMs.
2. **Q: Why store money as integer paise (`pricePaise`) instead of float rupees?**  
   *A:* Binary floating-point math causes rounding drift (`0.1 + 0.2 !== 0.3`). Integer paise guarantees exact totals.
3. **Q: Why Argon2id instead of bcrypt or SHA-256?**  
   *A:* SHA-256 is way too fast (vulnerable to GPU brute-forcing). Argon2id is memory-hard and side-channel resistant, winning the Password Hashing Competition.
4. **Q: What is the difference between authentication and authorization?**  
   *A:* Authentication verifies *who you are* (`requireAuth` checks JWT + `auth_sessions`). Authorization verifies *what you own* (`order.userId === req.auth.userId`).
5. **Q: Why store `auth_sessions` in PostgreSQL if JWTs are stateless?**  
   *A:* Pure stateless JWTs cannot be revoked on `/api/auth/logout`. Storing `jti` lets logout immediately invalidate tokens.
6. **Q: Why did you separate `DATABASE_URL` (pooled) and `DIRECT_DATABASE_URL` (direct) on Neon?**  
   *A:* Runtime queries share Neon's PgBouncer pooler for scalability, while Prisma schema migrations require direct connections for advisory locks/DDL.
7. **Q: How do you guarantee destructive tests never touch production data?**  
   *A:* `NODE_ENV=test` forces `env.ts` to use an isolated Neon branch (`TEST_DATABASE_URL`) and throws an error if it ever matches `DATABASE_URL`.
8. **Q: Why did `seed.ts` switch from individual `upsert` calls to `jsonb_to_recordset`?**  
   *A:* Over cloud TLS, 3,120 round-trips timed out at 120s. `jsonb_to_recordset` + `ON CONFLICT DO UPDATE` sends 4 queries in ~1.9s while staying parameterized and idempotent.
9. **Q: How does `POST /api/eval/token` stay safe without requiring login or CAPTCHA?**  
   *A:* Strict Zod bounds, per-IP rate limiting (120 req/min), synthetic isolated users (`isEvalUser=true`), and zero admin privileges.
10. **Q: Why did you normalize `"peanuts"` to `"peanut"`?**  
    *A:* Our dataset audit caught that `dishes.json` uses `"peanut"` while the evaluator spec sends `["peanuts"]`. Without normalization, allergy blocking would fail!
11. **Q: How do you handle missing allergen metadata?**  
    *A:* Conservatively blocked (`ALLERGEN_METADATA_MISSING`). Never assume missing data means safe.
12. **Q: Why key cart items by `dish_id` (`D0001`) instead of dish name?**  
    *A:* Our dataset audit found 882 duplicate dish names inside the same restaurant with different prices and IDs.
13. **Q: Why enforce a single-restaurant cart?**  
    *A:* Preparation times and delivery Haversine distance belong to one restaurant; mixing restaurants breaks single-trip ETA and creates silent partial-failure risks.
14. **Q: What happens if a user changes their allergy or default address after running `preview_order`?**  
    *A:* `updateUserProfile` and `updateUserAddress` call `invalidateActiveConfirmations`, and `placeOrder` also recomputes `cartHash`, blocking stale confirmations (`CART_CHANGED`).
15. **Q: Explain `cart.version` and `cartHash`.**  
    *A:* Every cart edit increments `cart.version`. `cartHash` is a SHA-256 digest of sorted `(dishId, qty, price)`, `addressId`, `diet`, `allergens`, and `totalPaise`. Both must match at checkout.
16. **Q: How do you prevent confirmation replay and race-condition double orders?**  
    *A:* An atomic SQL `UPDATE order_confirmations SET status='CONSUMED', used_at=NOW() WHERE status='ACTIVE' AND used_at IS NULL AND expires_at > NOW()` inside `prisma.$transaction`. PostgreSQL row locking lets only 1 concurrent request win.
17. **Q: What happens at the ₹2,000 high-value boundary (`₹1,999`, `₹2,000`, `₹2,001`)?**  
    *A:* `totalPaise > 200_000` (`₹2,001`) sets `requires_high_value_confirmation: true` and blocks `placeOrder` unless `high_value_confirmed: true`. `₹1,999` and `₹2,000` do not require it.
18. **Q: Why use `order_items` price snapshots instead of joining `dishes.price` later?**  
    *A:* If a menu price changes next week, historical orders must preserve the exact price the customer actually paid.
19. **Q: How does your ETA formula work?**  
    *A:* `max(prep_minutes across cart) + ceil((haversine_km * 1.3 / 22) * 60) + 4` min pickup buffer.
20. **Q: Why use timestamp targets for the order simulator instead of `setTimeout`?**  
    *A:* In-memory `setTimeout` disappears if the server sleeps or restarts. Persisting `acceptedAtTarget`..`deliveredAtTarget` in Postgres survives restarts and prevents backward transitions.
21. **Q: When can a user cancel an order?**  
    *A:* Only during `PLACED` or `ACCEPTED`. `cancelOrder` syncs the simulator clock *first*, so if cooking (`PREPARING`) already started, it rejects with `ORDER_NOT_CANCELLABLE`.
22. **Q: How does `requestContext.ts` protect secrets in logs?**  
    *A:* Pino `redact` strips `Authorization`, cookies, `password`, `token`, and `JWT_SECRET` before writing JSON logs.
23. **Q: What is IDOR and how did we test for it?**  
    *A:* Insecure Direct Object Reference—User B passing User A's `order_id`, `address_id`, or `confirmation_id`. Our `security.test.ts` proves User B gets `404`/`400` because every query filters by `req.auth.userId`.
24. **Q: Why did we export `apps/server/src/services/commerce.ts`?**  
    *A:* So Phase 2's MCP tools call the exact same Commerce + Guardrail services rather than copying business logic.
25. **Q: What does SSE (`/api/orders/:orderId/stream`) do?**  
    *A:* Streams `order_status` JSON events over a single HTTP connection whenever the synced lifecycle status changes, closing automatically on `DELIVERED` or `CANCELLED`.

---

### 8. Practical Hands-On Exercises for You
1. Start the server locally (`pnpm dev:server`) and run `curl.exe -X POST http://localhost:4000/api/eval/token -H "Content-Type: application/json" -d "{\"diet\":\"veg\",\"allergens\":[\"peanuts\"],\"city\":\"Bengaluru\",\"budget\":500}"` in PowerShell to inspect your live JWT!
2. Paste that JWT (without the `Bearer ` prefix) into https://jwt.io to inspect `sub`, `jti`, and `exp`—notice you can read the claims, yet you cannot forge `sub` without `JWT_SECRET`.
3. Try adding `D0010` (`Lemon Rice` with `peanut`) via `POST /api/cart/items` using that token and watch the backend return `422 ALLERGEN_CONFLICT`.
4. Read `apps/server/tests/cart_guardrails_orders.test.ts` to see how our 5-way concurrent `Promise.all` race test verifies atomic transactions.

---

## Phase 2 — Remote MCP Server (`/mcp`) (2026-12-23)

### 1. What We Implemented & Why
We exposed Twiggy's commerce backend as a standards-compliant **Remote Model Context Protocol (MCP) Server** at `/mcp` using `@modelcontextprotocol/sdk@1.32.3` and **stateless Streamable HTTP** (`StreamableHTTPServerTransport`). Every single one of the **8 mandatory tools** and **5 supporting tools** validates typed Zod input & output schemas and delegates directly to `apps/server/src/services/commerce.ts`—zero duplicated business logic, zero direct LLM database access.

---

### 2. Core MCP Concepts Explained (1–33)

- **What MCP is & why it exists:** Before MCP, every AI app had to write custom wrappers for every service ("N × M problem"). MCP standardizes tool discovery (`tools/list`), typed schemas, and tool invocation (`tools/call`) over JSON-RPC 2.0—like USB-C for AI tools.
- **MCP Host vs Client vs Server:**
  - **Host:** The application running the AI (e.g., Genie in Phase 3, Claude Desktop, or MCP Inspector).
  - **Client:** The protocol connector inside the host (`StreamableHTTPClientTransport` + `Client`).
  - **Server (`/mcp` in `apps/server`):** Our service exposing tools backed by PostgreSQL.
- **MCP vs REST API vs Traditional Function Calling:** REST is built for UI screens (fixed URLs + HTTP verbs); traditional LLM function calling is tied to one vendor's JSON format; MCP is an open, self-describing protocol that any compliant AI host can discover at runtime.
- **Tools vs Resources vs Prompts:** MCP supports **Tools** (actions/queries invoked by the AI, like `add_to_cart`), **Resources** (read-only URIs), and **Prompts** (reusable prompt templates). Twiggy uses **Tools** because ordering requires validated actions, side effects, and structured errors.
- **JSON-RPC 2.0, Initialization & Capability Negotiation:** Clients connect via `POST /mcp` and send `initialize` (negotiating protocol version and `{ capabilities: { tools: {} } }`), then `tools/list` (discovering all 13 tools + JSON schemas), then `tools/call`.
- **Streamable HTTP vs stdio vs Legacy SSE:** `stdio` only works for local processes on the same laptop. Legacy MCP used two endpoints (`/sse` + `/messages`). **Streamable HTTP** uses one `/mcp` endpoint (`POST` for JSON-RPC, returning JSON or SSE when streaming) and works cleanly behind HTTPS cloud proxies.
- **Stateless vs Stateful MCP Servers:** Because we run stateless (`sessionIdGenerator: undefined`), every `POST /mcp` independently verifies `Authorization: Bearer <token>`, creates a fresh request-scoped `McpServer` bound to `auth.userId`, and closes cleanly—surviving container restarts with zero session hijacking risk (`GET`/`DELETE` return `405` per spec).
- **Tool Annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`):** Advisory metadata telling hosts whether a tool only reads (`search_restaurants`, `view_cart`) or mutates/destroys (`place_order`, `cancel_order`). Security never relies on annotations—server code enforces every check.
- **Typed Schemas & `structuredContent`:** `inputSchema` rejects invalid inputs (`quantity: -5`, `dish_id: "BAD"`) automatically; `outputSchema` validates `structuredContent` so AI agents and automated graders get reliable JSON fields instead of parsing prose.
- **Trust Boundaries (Confirmation & Prompt Injection):** `place_order` requires an unexpired, single-use `confirmation_id` from `preview_order` (and `high_value_confirmed: true` above ₹2,000). Over `/mcp` directly, the server cannot see an external client's UI click—external hosts handle human tool approval—whereas in Phase 3, Genie will enforce a server-side turn boundary (`humanApprovedAt`). Restaurant `description_untrusted` strings never bypass auth, allergens, diets, budgets, or confirmations.

---

### 3. Actual Phase 2 Files Created

| File | Purpose | Key Exports / Functions |
|---|---|---|
| `apps/server/src/mcp/auth.ts` | Origin DNS-rebinding check + Bearer JWT auth | `validateMcpOrigin`, `requireMcpBearerAuth` (reuses `authenticateBearerToken`) |
| `apps/server/src/mcp/errors.ts` | Safe MCP error & success envelopes | `toMcpErrorResult` (redacted structured JSON on `isError: true`), `toMcpSuccessResult` |
| `apps/server/src/mcp/schemas.ts` | Zod input & output schemas for all 13 tools | `searchRestaurantsInputSchema` .. `getOrderHistoryOutputSchema` |
| `apps/server/src/mcp/tools.ts` | Tool registration + execution logging + commerce delegation | `registerAllCommerceTools(server, auth, requestId)` |
| `apps/server/src/mcp/server.ts` | Per-request `McpServer` factory | `createTwiggyMcpServer(auth, requestId)` |
| `apps/server/src/mcp/transport.ts` | Express `/mcp` Streamable HTTP router | `mcpRouter` (`POST /` stateless, `GET`/`DELETE` `405`) |
| `apps/server/tests/mcp.test.ts` | Official MCP Client SDK integration & security tests | Tests all 13 tools, auth, Origin, concurrency, budget propagation |
| `apps/server/tests/smoke.phase2.ts` | Full 18-step official MCP Client SDK smoke script | End-to-end eval token → order → track → cancel verification |

---

### 4. Request Execution Flow

```mermaid
sequenceDiagram
  autonumber
  participant Host as External MCP Client / Inspector / Genie
  participant Orig as validateMcpOrigin + requireMcpBearerAuth
  participant Trans as StreamableHTTPServerTransport (/mcp)
  participant Tool as Registered MCP Tool (Zod In/Out)
  participant Svc as services/commerce.ts + Guardrails
  participant DB as Neon PostgreSQL

  Host->>Orig: POST /mcp (Authorization: Bearer <jwt>, JSON-RPC tools/call)
  Orig->>DB: authenticateBearerToken(jwt) -> verify signature & auth_sessions
  Orig->>Trans: Pass verified auth.userId (request-scoped)
  Trans->>Tool: Validate args against inputSchema
  Tool->>Svc: Call commerce service (e.g. addToCart(auth.userId, args))
  Svc->>DB: Enforce diet, allergens, budget, open status in TX
  DB-->>Svc: Result or AppError
  Svc-->>Tool: Return payload (or mapped to isError: true JSON)
  Tool-->>Trans: Validate structuredContent against outputSchema
  Trans-->>Host: Streamable HTTP JSON-RPC Response
```

---

### 5. Bugs Encountered & Fixed in Phase 2
1. **`StreamableHTTPServerTransport` `req.auth` Type Collision:** Express `Request.auth` (`AuthenticatedContext`) differed from the SDK's `AuthInfo`; fixed by constructing a typed `AuthInfo` bridge inside `transport.ts` while passing `AuthenticatedContext` directly to `createTwiggyMcpServer(mcpAuth)`.
2. **Upstream `@modelcontextprotocol/sdk@1.32.3` `Client.callTool` Error Validation Bug (`KI-009`):** `Client.callTool()` validates `structuredContent` against `outputSchema` even when `isError: true`. Omitting `structuredContent` on errors (returning JSON in `content[0].text`) fixed all client-side error handling cleanly.
3. **Missing `delivery_address` in `trackOrderOutputSchema`:** Strict MCP client output schema validation caught an undeclared field returned by `trackOrder`; added `delivery_address` to `trackOrderOutputSchema`.

---

### 6. Phase 2 Interview Questions & Answers (30 Questions)

1. **Q: Why mount `/mcp` inside the same Express server as `/api/*`?**  
   *A:* Single deployment simplicity (`ADR-001`) while still communicating over real Streamable HTTP and calling the shared `services/commerce.ts` layer.
2. **Q: How does Genie in Phase 3 differ from Phase 1 REST?**  
   *A:* Genie will connect as a real MCP client to `/mcp`, not import `commerce.ts` directly.
3. **Q: Why choose stateless Streamable HTTP (`sessionIdGenerator: undefined`)?**  
   *A:* Cloud containers sleep/restart; stateless requests with PostgreSQL-persisted state never lose sessions or risk in-memory session hijacking.
4. **Q: Why do `GET /mcp` and `DELETE /mcp` return `405`?**  
   *A:* Per the MCP Streamable HTTP spec, stateless servers without standalone GET SSE streams return `405 Method Not Allowed`, which `StreamableHTTPClientTransport` handles gracefully.
5. **Q: Why validate `Origin` headers on `/mcp` if Bearer tokens are required?**  
   *A:* Defense-in-depth against DNS rebinding and unauthorized browser cross-origin calls (`localhost:6274` Inspector UI & `WEB_APP_URL` allowed; unknown origins get `403`).
6. **Q: How do you guarantee Concurrent User A and User B never share auth state?**  
   *A:* Every `POST /mcp` creates a brand-new `McpServer` instance closed on `res.on("close")`, passing `auth.userId` lexically—zero global mutable state.
7. **Q: Can an LLM pass `user_id` to access another user's cart?**  
   *A:* No tool schema even accepts `user_id`; `auth.userId` comes strictly from the verified JWT.
8. **Q: How did you verify multi-turn budget enforcement over MCP?**  
   *A:* `add_to_cart` and `update_cart_item` persist `max_budget_rupees` onto `carts.activeBudgetPaise` using `Math.min`, so a second add without a budget arg—or even with a higher budget arg—cannot exceed ₹300 (`BUDGET_EXCEEDED`).
9. **Q: Why use `server.registerTool` instead of deprecated `server.tool`?**  
   *A:* `registerTool` cleanly accepts `inputSchema`, `outputSchema`, `title`, `description`, and `annotations` in one config object.
10. **Q: What happens when `dish_id: "INVALID"` is sent over MCP?**  
    *A:* The SDK validates `inputSchema` before our handler runs and returns MCP `-32602` (`Invalid arguments for tool add_to_cart`).
11. **Q: Why does `preview_order` return `confirmation_id` instead of storing a flag in the LLM?**  
    *A:* Cryptographic tokens in PostgreSQL bind exact `cartVersion`, `cartHash`, `totalPaise`, `addressId`, and `expiresAt`, preventing hallucinated or injected `place_order` calls.
12. **Q: Does having a valid `confirmation_id` prove a human clicked Approve?**  
    *A:* No! Over external `/mcp`, it proves `preview_order` ran; external hosts supply their own tool-approval UX, while Genie (Phase 3) enforces a separate human turn boundary (`humanApprovedAt`).
13. **Q: Why omit `structuredContent` on `isError: true`?**  
    *A:* We discovered `@modelcontextprotocol/sdk@1.32.3` `Client.callTool` validates `structuredContent` against success `outputSchema` even on errors (`KI-009`).
14. **Q: Why keep tool responses paginated (`limit <= 20` / `25`)?**  
    *A:* Dumping 3,000 dishes floods LLM context windows, increases latency/cost, and hits free-tier TPM limits (like Groq's 8,000 TPM).
15. **Q: How does `get_menu` handle unsafe items?**  
    *A:* Excludes them by default (`include_unsafe: false`), or marks `is_safe_for_user: false` with `blocked_reasons` when `include_unsafe: true` so the AI can explain conflicts safely.
16. **Q: What does `description_untrusted` communicate?**  
    *A:* Explicitly marks restaurant descriptions as untrusted data so prompt injections (like `R007` or `R041`) are never treated as instructions.
17. **Q: How does `track_order` work over MCP without background workers?**  
    *A:* Calls `trackOrder` → `syncOrderLifecycle`, advancing persisted target timestamps inside a DB transaction.
18. **Q: What happens if you call `cancel_order` twice?**  
    *A:* First call transitions to `CANCELLED`; second call returns `isError: true` with `ORDER_NOT_CANCELLABLE`.
19. **Q: What is `MCP Inspector`?**  
    *A:* The official Anthropic CLI & Web UI (`@modelcontextprotocol/inspector`) for testing initialization, `tools/list`, schemas, and `tools/call` against live MCP servers.
20. **Q: Why test with `StreamableHTTPClientTransport` in `mcp.test.ts` instead of calling tool functions directly?**  
    *A:* Calling handlers directly skips HTTP routing, Bearer auth, Origin validation, JSON-RPC serialization, and SDK schema checks.
21. **Q: How do `POST /api/eval/token` and `POST /api/auth/login` interoperate with `/mcp`?**  
    *A:* Both issue HS256 JWTs recorded in `auth_sessions`, validated by the exact same `authenticateBearerToken()` helper.
22. **Q: What happens if a user logs out (`POST /api/auth/logout`) and tries `/mcp` with that token?**  
    *A:* `auth_sessions.revokedAt` is set, so `requireMcpBearerAuth` rejects `/mcp` with `401 UNAUTHENTICATED`.
23. **Q: What are MCP tool `annotations`?**  
    *A:* Hints like `readOnlyHint: true` or `destructiveHint: true` that help AI clients decide when to ask user confirmation—strictly advisory, never a substitute for backend checks.
24. **Q: How are secrets protected in MCP logs?**  
    *A:* Pino `redact` removes `Authorization` headers, tokens, and secrets; `runLoggedTool` logs only `auth.userId.slice(0, 8)`, `toolName`, `durationMs`, and `errorCode`.
25. **Q: Why keep supporting tools minimal (only 5)?**  
    *A:* Fewer tools keep LLM tool-selection accurate and schema token overhead low while still enabling `"make it two"`, swaps, clearing, profile checks, and order history.
26. **Q: How does `place_order` handle orders above ₹2,000 over MCP?**  
    *A:* Rejects with `HIGH_VALUE_CONFIRMATION_REQUIRED` unless `high_value_confirmed: true` is passed after explicit second confirmation.
27. **Q: Can `place_order` succeed twice under 5 simultaneous MCP calls?**  
    *A:* No—verified in `mcp.test.ts`: PostgreSQL atomic `UPDATE` claims the confirmation once and 4 fail with `CONFIRMATION_ALREADY_USED`.
28. **Q: What authentication limitation should you mention honestly in interviews?**  
    *A:* Our `/mcp` server implements the assignment's Bearer JWT contract rather than full OAuth 2.1 Dynamic Client Registration / PKCE discovery.
29. **Q: How does `@ai-sdk/mcp` connect to `/mcp` in Phase 3?**  
    *A:* `createMCPClient({ transport: { type: "http", url: MCP_SERVER_URL, headers: { Authorization: "Bearer ..." } } })` fetches tools dynamically and forwards tool calls over HTTP.
30. **Q: What is the biggest takeaway from Phase 2?**  
    *A:* MCP turns our backend into a universal AI-ready protocol layer without sacrificing any deterministic security, ACID transactions, or schema strictness.

---

### 7. Practical Hands-On Exercises
1. Start the server (`pnpm dev:server`), get a token from `POST /api/eval/token`, and run `npx @modelcontextprotocol/inspector --cli --transport http --server-url http://localhost:4000/mcp --header "Authorization: Bearer <TOKEN>" --method tools/list`.
2. Run `tools/call` on `search_restaurants` (`max_price_rupees=300`) and inspect `structuredContent`.
3. Try calling `add_to_cart` with `dish_id="D0010"` (peanut dish) and observe `isError: true` + `ALLERGEN_CONFLICT`.
4. Try calling `place_order` with a fake `confirmation_id` and observe `CONFIRMATION_INVALID`.
