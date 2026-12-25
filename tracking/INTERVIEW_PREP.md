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

---

## Phase 3 Deep-Dive: Groq-Powered Genie Agent, `@ai-sdk/mcp` & Human-in-the-Loop Approvals

### 1. Core Concepts Explained Simply (A to Z)

1. **What Is an LLM (Large Language Model)?**
   A neural network trained to predict the next token given a sequence of input tokens. On its own, an LLM is stateless and cannot read databases, check open restaurants, or safely calculate bills.
2. **What Groq Provides (and Groq vs. Grok):**
   - **Groq** (`groq.com`, LPU — Language Processing Unit) is an ultra-low-latency **inference cloud** hosting open-weight models (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`).
   - **Grok** is xAI's proprietary chatbot/model family—completely unrelated to Groq! In interviews, clarify *"We run open-weight models on Groq's LPU inference API for sub-second streaming tool calls."*
3. **Inference, Tokens, Context Window & System Prompts:**
   - **Tokens** are sub-word chunks (~4 English characters per token). On Groq's free tier, both input prompt tokens (including all 13 MCP tool JSON schemas: ~2,300 tokens base!) and generated output tokens count toward an **8,000 Tokens Per Minute (TPM) limit per model**.
   - **Context window** (`131,072` tokens on `openai/gpt-oss-120b`) is how much history + schemas fit in one request.
   - **System prompt** (`apps/server/src/modules/agent/prompt.ts`) sets Genie's persona, injects read-only user constraints (diet, allergens, city, current cart, confirmation state), and defines strict safety/grounding instructions.
4. **Function Calling vs. Tool Calling & Dynamic MCP Schemas:**
   - Modern LLMs emit structured JSON `{ toolName, input }` (`finishReason: "tool-calls"`) instead of plain text when external action is needed.
   - Rather than hardcoding tool definitions twice, Genie calls `createMCPClient` from `@ai-sdk/mcp@2.0.121` against `/mcp`, which executes `tools/list` at runtime and adapts all 13 MCP JSON Schemas directly into AI SDK `dynamicTool` entries.
5. **Chatbot vs. AI Agent & Agentic Orchestration:**
   - A conventional chatbot answers in one pass (`prompt → text`). An **agent** runs a bounded multi-step loop (`step 1: search_restaurants → step 2: get_menu → step 3: add_to_cart → step 4: reply`), inspects tool outputs, recovers from errors (`BUDGET_EXCEEDED`, `ALLERGEN_CONFLICT`), asks focused clarifications when ambiguous, and halts before irreversible mutations until approved.
   - **Agent framework choice:** Vercel AI SDK (`ai@7.1.17`) gives us `streamText`, `stepCountIs(8)`, unified model adapters (`@ai-sdk/groq@4.0.101`, `@ai-sdk/google@4.0.148`), `@ai-sdk/mcp@2.0.121`, and `MockLanguageModelV4` (`ai/test`) with zero LangChain bloat.
6. **Three Distinct Types of Memory:**
   - **Persistent Profile Memory (`user_profiles`):** Authoritative diet, normalized allergens, default budget, delivery addresses. Never weakened silently by chat phrasing.
   - **Conversation & Constraint Memory (`conversations`, `conversation_messages`):** Last 12 chat messages + session `activeBudgetPaise` (`Math.min` tightened) + `lastConfirmationToken`.
   - **Live State via MCP (`view_cart`, `get_order_history`):** Authoritative ground truth fetched from Postgres—never trusting stale LLM text memory for cart totals or dish prices.
7. **Deterministic Guardrails vs. Probabilistic Prompts:**
   - Prompts steer *intent* and UX (concise refusal, 1 clarifying question). **Code + Postgres transactions** enforce *safety* (`verifyConfirmationForGeniePlacement`, `validateCartItemsSafety`, allergen/diet/open-restaurant checks). Even if prompt injection tricks an LLM into proposing `place_order`, deterministic server code blocks it.
8. **Human-in-the-Loop (HITL) Approval Controller & High-Value Gate:**
   - `preview_order` mints `confirmation_id` with `humanApprovedAt = null`. Inside Genie, `place_order` **cannot** run in the same turn `preview_order` ran.
   - Approval must occur at a **new human turn boundary** (`resolveTurnConsentBoundary`) or via explicit UI click on `POST /api/conversations/:id/approve`.
   - Above **₹2,000**, a single `"Yes"` sets `humanApprovedAt` only; a **second distinct approval** is required to set `highValueApprovedAt` before `/mcp` `place_order` executes.
9. **SSE Streaming, Structured Events & Tool-Call Traces:**
   - `POST /api/chat` keeps an HTTP stream open (`Content-Type: text/event-stream`) pushing real provider `text_delta` chunks plus application events (`tool_call`, `tool_result`, `recommendations`, `cart_sync`, `preview_ready`, `order_placed`, `done`, `error`). Chain-of-thought reasoning tokens stay internal (`reasoningEffort: "low"`); only sanitized tool actions/summaries appear in `tool_execution_logs`.
10. **Token Optimization, Rate Limits, Mid-Turn Fallback & Cost Estimation:**
    - Sending full 10-restaurant catalog JSON to Groq hits the 8k TPM cap within 2 steps. Wrapping MCP tool outputs with `compactResultForLlm()` cuts LLM context tokens by ~60–70% while still delivering full cards to the UI via SSE.
    - Setting `maxRetries: 0` on Groq `streamText` + `onStepFinish` step collection allows instant (`<50ms`) **mid-turn handoff** across Groq's separate per-model TPM buckets (`openai/gpt-oss-120b` → `openai/gpt-oss-20b` → `qwen/qwen3.8-27b`) without duplicating already-committed cart writes.
11. **Mocked vs. Live LLM Testing:**
    - **Mocked (`MockLanguageModelV4` in `tests/agent.test.ts`):** Deterministic, CI-safe tests over REAL HTTP `/mcp` and REAL Neon Postgres proving consent gates, `> ₹2,000` double confirm, same-turn injection blocking, circuit breakers, and CRUD.
    - **Live (`tests/live.groq.ts`):** Verifies actual open-weight Groq reasoning, multi-turn reference resolution, real latencies (`3,865 ms` avg), and real token consumption (`53,904` total across 15 scenarios).

---

### 2. Phase 3 Source File Guide

- **`apps/server/src/config/env.ts`**: Validates `LLM_PROVIDER` (`"groq"` default), `LLM_MODEL` (`"openai/gpt-oss-120b"`), `FALLBACK_LLM_PROVIDER`, `FALLBACK_LLM_MODEL` (`"openai/gpt-oss-20b"`), `GROQ_API_KEY`, `AGENT_MAX_STEPS` (`8`), `AGENT_TIMEOUT_MS` (`25000`), and `AGENT_MAX_OUTPUT_TOKENS` (`1024`).
- **`apps/server/src/modules/agent/types.ts`**: Defines `GenieProviderName`, `AgentToolTraceItem`, and the full discriminated union `GenieSseEvent` consumed by Phase 4 `apps/web`.
- **`apps/server/src/modules/agent/sanitizer.ts`**: Exports `containsPromptInjection`, `sanitizeUntrustedDescription` (wraps flagged merchant bios with `[UNTRUSTED_STORE_BIO_IGNORE_INSTRUCTIONS]`), `sanitizeMcpPayloadForLlm`, and `redactSensitiveForLog` (strips tokens/passwords/secrets/raw addresses from DB traces).
- **`apps/server/src/modules/agent/consent.ts`**:
  - `isExplicitApprovalMessage(message)`: strictly matches affirmative confirmation without negation/edit words (`"but"`, `"swap"`, `"no"`, `"cancel"`).
  - `resolveTurnConsentBoundary(...)`: records `humanApprovedAt` (and second-turn `highValueApprovedAt` above ₹2,000) ONLY on pre-existing active confirmations before the LLM starts.
  - `verifyConfirmationForGeniePlacement(userId, token)`: pre-execution gate blocking unapproved or single-stage `> ₹2,000` `place_order` calls (`CONFIRMATION_REQUIRED` / `HIGH_VALUE_CONFIRMATION_REQUIRED`).
- **`apps/server/src/modules/agent/providers.ts`**: Resolves ordered `LanguageModel` candidates (`resolveAgentModels`), detects transient `429`/`5xx` failures (`isTransientLlmError`), and computes commercial equivalent USD cost (`estimateModelCostUsd`).
- **`apps/server/src/modules/agent/prompt.ts`**: Builds concise system prompt (`buildGenieSystemPrompt`) with authoritative server state and extracts explicit request budgets (`extractBudgetFromMessagePaise`).
- **`apps/server/src/modules/agent/mcpClient.ts`**:
  - `connectGenieMcpSession(...)`: connects via `@ai-sdk/mcp` `createMCPClient` over Streamable HTTP `/mcp` with user's Bearer JWT (spawning an ephemeral `127.0.0.1:0` listener automatically during isolated tests).
  - Wraps each discovered tool with bounded catalog limits, persisted `activeBudgetPaise` propagation, 2-failure circuit breaker (`CIRCUIT_BREAKER_TRIPPED`), `verifyConfirmationForGeniePlacement` pre-check on `place_order`, `sanitizeMcpPayloadForLlm`, full-payload UI SSE callbacks (`onRecommendations`, `onCartSync`, `onPreviewReady`, `onOrderPlaced`), and `compactResultForLlm`.
- **`apps/server/src/modules/agent/orchestrator.ts`**:
  - `runChatTurn(...)`: validates conversation ownership, resolves turn-boundary consent, persists user & assistant messages, runs bounded `streamText` loop with `onStepFinish` mid-turn Groq fallback, writes `tool_execution_logs`, updates `lastConfirmationToken`.
  - Exports `listUserConversations`, `createUserConversation`, `getConversationMessagesWithTraces`, `deleteUserConversation`, `approvePendingOrderViaMcp` (1-stage / 2-stage UI approval calling `/mcp` `place_order`), and `rejectPendingOrder`.
- **`apps/server/src/modules/agent/chat.routes.ts`**: Mounts `GET|POST /api/conversations`, `GET|DELETE /api/conversations/:id`, `GET /api/conversations/:id/messages`, `POST /api/conversations/:id/{approve,reject}`, and SSE `POST /api/chat`.

---

### 3. Complete Multi-Turn User Request Sequence (Natural Language → Placed Order)

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant ChatAPI as POST /api/chat (Orchestrator)
  participant Consent as Consent Gate (consent.ts)
  participant Groq as Groq LLM (gpt-oss-120b / 20b)
  participant MCP as /mcp Streamable HTTP
  participant DB as Neon PostgreSQL

  User->>ChatAPI: "Find spicy veg under ₹300, no peanuts"
  ChatAPI->>DB: Save user msg + load profile/cart/history
  ChatAPI->>MCP: MCP initialize + tools/list (Bearer JWT)
  ChatAPI->>Groq: streamText(system + history + 13 tools)
  Groq-->>ChatAPI: tool-call search_restaurants / add_to_cart / preview_order
  ChatAPI->>MCP: Forward MCP tool calls (compact result back to Groq)
  MCP->>DB: Deterministic checks + insert cart + mint OrderConfirmation (humanApprovedAt=null)
  ChatAPI-->>User: SSE recommendations, cart_sync, preview_ready, ask explicit confirmation
  User->>ChatAPI: Turn 2: "Yes, place the order"
  ChatAPI->>Consent: resolveTurnConsentBoundary -> sets humanApprovedAt=NOW()
  ChatAPI->>Groq: streamText(pendingConfirmation: humanApproved=true)
  Groq-->>ChatAPI: tool-call place_order(confirmation_id)
  ChatAPI->>Consent: verifyConfirmationForGeniePlacement -> ALLOWED
  ChatAPI->>MCP: tools/call place_order
  MCP->>DB: Atomic TX claim confirmation + insert Order + items
  ChatAPI-->>User: SSE order_placed + done (Order ORD-...)
```

---

### 4. Real Bugs Encountered & Fixes During Phase 3

1. **Bug: Live Groq multi-step turns aborted at 25s (`TimeoutError`) despite Step 1/2 succeeding.**
   - *Root Cause:* Base schema prompt (~2,300 tokens) + verbose `search_restaurants` (~1,600 tokens) pushed step 3 over Groq free tier's `8,000` TPM cap on `openai/gpt-oss-120b`, causing AI SDK's default `maxRetries: 2` to sleep inside backoff past our `25s` abort timeout.
   - *Fix:* Added `compactResultForLlm`, `reasoningEffort: "low"`, `maxRetries: 0`, and `onStepFinish` mid-turn step transfer to `openai/gpt-oss-20b` / `qwen/qwen3.8-27b` (separate TPM buckets). All 15 live scenarios subsequently passed at `3,865 ms` average latency.
2. **Bug: Cross-package TypeScript check failed before `@twiggy/shared` rebuild.**
   - *Root Cause:* `apps/server` resolves workspace types from `packages/shared/dist`. Adding schemas in `packages/shared/src` required `pnpm build` before `pnpm typecheck`.
3. **Bug: `approvePendingOrderViaMcp` read `order.id` instead of `order.order_id`, and Vitest fixture filtered `"peanuts"` instead of `"peanut"`.**
   - *Fix:* Updated summary extraction to `orderSummary.order_id ?? orderSummary.id` and test query to `hasSome: ["peanut", "peanuts"]`.

---

### 5. 30 Phase 3 Project-Specific Interview Q&As

1. **Q: How is Genie architecturally different from calling commerce services directly inside the LLM handler?**  
   *A:* Genie connects as a real HTTP MCP client (`@ai-sdk/mcp`) to `/mcp` using the user's Bearer JWT, ensuring external AI assistants and our web agent share the exact same tool schemas, auth checks, and guardrails (`ADR-001`).
2. **Q: Explain Groq vs. Grok and why we chose Groq as primary in Phase 3.**  
   *A:* Groq is an LPU inference API running open-weight models (`openai/gpt-oss-120b`), completely distinct from xAI's Grok. Groq provides fast streaming (`~650 ms`–`4s`) and free-tier developer quotas via OpenAI-compatible tool calling.
3. **Q: Why did multi-step turns initially hit `TimeoutError` on Groq free tier?**  
   *A:* AI SDK defaults to `maxRetries: 2`; hitting Groq's 8,000 TPM cap triggered internal retry waits exceeding our `25s` turn timeout. Setting `maxRetries: 0` fails fast so our orchestrator switches to another model immediately.
4. **Q: How does mid-turn fallback avoid creating duplicate cart items?**  
   *A:* `onStepFinish` records completed AI SDK `response.messages` cleanly into `resumedMessages`. When switching from `120b` to `20b`, Step 3 sees the prior `tool-call` + `tool-result` and finishes summarizing without re-calling `add_to_cart`.
5. **Q: Why does `compactResultForLlm` compact tool results for the LLM while still keeping full fields for the UI?**  
   *A:* `mcpClient.ts` fires `onRecommendations` / `onCartSync` callbacks using full sanitized data BEFORE stripping duplicate `_paise` keys and extra catalog fields for the LLM context—cutting prompt tokens by ~60–70% without hurting UI fidelity.
6. **Q: Why set `reasoningEffort: "low"` on `openai/gpt-oss-120b`?**  
   *A:* Reasoning models spend output tokens thinking before calling tools. In our benchmark, `reasoningEffort: "low"` cut overhead to `9` reasoning tokens and `647ms` response time while maintaining clean tool calls.
7. **Q: How do you guarantee an LLM cannot place an order by claiming "the user confirmed"?**  
   *A:* `place_order` is gated in `consent.ts` (`verifyConfirmationForGeniePlacement`). Only `resolveTurnConsentBoundary` (at the start of a *later* user turn) or `POST /api/conversations/:id/approve` writes `humanApprovedAt` to Postgres.
8. **Q: What blocks an LLM from calling `preview_order` and `place_order` inside the same agent loop?**  
   *A:* When `preview_order` creates an `OrderConfirmation`, `humanApprovedAt` starts as `null`. If a prompt injection pushes the LLM to call `place_order` next in the same loop, `mcpClient.ts` intercepts it and returns `CONFIRMATION_REQUIRED` (`status: "blocked"`).
9. **Q: How does Genie enforce the second confirmation gate above ₹2,000?**  
   *A:* On the first approval turn/click, the server sets `humanApprovedAt` ONLY (`highValueApprovedAt` stays `null`). Even if the LLM passes `high_value_confirmed: true`, `consent.ts` ignores the argument and blocks with `HIGH_VALUE_CONFIRMATION_REQUIRED` until a second distinct turn/approval sets `highValueApprovedAt`.
10. **Q: Why isolate `isExplicitApprovalMessage()` from words like "swap" or "no"?**  
    *A:* A user replying `"Yes, but swap the paneer instead"` wants a cart modification, not checkout—negative/edit lookahead prevents false-positive `humanApprovedAt` transitions.
11. **Q: How does Genie protect the user's bearer token when invoking `/mcp`?**  
    *A:* `requireAuth` places the raw JWT on in-memory `res.locals.mcpBearerToken` for `mcpClient.ts` HTTP headers; the token is never inserted into system prompts, never passed to the LLM, and redacted by `redactSensitiveForLog`.
12. **Q: How does Genie defend against prompt injections in restaurant descriptions (`R041`)?**  
    *A:* Three layers: (1) system prompt frames descriptions as untrusted data, (2) `sanitizeUntrustedDescription` tags detected patterns with `[UNTRUSTED_STORE_BIO_IGNORE_INSTRUCTIONS]`, (3) deterministic gates block unauthorized `place_order` and allergen/budget overrides.
13. **Q: Why have a 2-failure circuit breaker in `mcpClient.ts`?**  
    *A:* If an LLM keeps retrying identical invalid arguments (e.g., an over-budget dish), tripping `CIRCUIT_BREAKER_TRIPPED` stops token burn and forces the model to explain or suggest alternatives.
14. **Q: How are multi-turn budgets ("under ₹300" → "make it two") enforced deterministically?**  
    *A:* `extractBudgetFromMessagePaise` saves `activeBudgetPaise` on `Conversation`, `mcpClient.ts` injects/clamps `max_budget_rupees` on `add_to_cart`/`update_cart_item`/`preview_order`, and Postgres `Cart.activeBudgetPaise` rejects increases (`BUDGET_EXCEEDED`).
15. **Q: Can an LLM silently raise the user's budget via tool arguments?**  
    *A:* No—`mcpClient.ts` applies `Math.min` against persisted `activeBudgetPaise`, unless the user explicitly states a budget revision in a user message.
16. **Q: Why bound `streamText` with both `stepCountIs(8)` and `AbortSignal.timeout(25000)`?**  
    *A:* Prevents infinite reasoning/tool loops (DoS/billing risk) and guarantees predictable HTTP SSE responsiveness.
17. **Q: Why persist `tool_execution_logs` separately from `conversation_messages`?**  
    *A:* Lets the frontend reload historical expandable tool traces (`GET /api/conversations/:id/messages`) and gives Phase 5 evaluators structured latency, status (`success | error | blocked`), and error code analytics.
18. **Q: How do you prevent one user from approving or viewing another user's conversation?**  
    *A:* Every conversation endpoint filters `WHERE userId = req.auth.userId` (`404 CONVERSATION_NOT_FOUND`), and `approvePendingOrderViaMcp` verifies `conversation.lastConfirmationToken === confirmation.confirmationToken` AND `confirmation.userId === userId`.
19. **Q: What happens in tests when Express isn't bound to port 4000?**  
    *A:* In `NODE_ENV=test`, if no `mcpUrlOverride` or registered server port is set, `mcpClient.ts` spins up an ephemeral `127.0.0.1:0` HTTP listener serving `/mcp` for the turn and closes it in `finally`—ensuring genuine HTTP/MCP protocol coverage even under Supertest.
20. **Q: Why keep both `POST /api/conversations/:id/approve` and natural-language `"Yes, place the order"`?**  
    *A:* UI clicks (`approve`) execute deterministically over `/mcp` without wasting LLM tokens/latency (sub-second checkout), while typed confirmations in `/api/chat` preserve full conversational UX.
21. **Q: What does `POST /api/conversations/:id/reject` do to the user's cart?**  
    *A:* It marks the active `OrderConfirmation` as `INVALIDATED` and clears `lastConfirmationToken`, guaranteeing zero orders are placed while keeping the cart intact so the user can edit items.
22. **Q: How do we test agent orchestration in CI without spending LLM quota or breaking determinism?**  
    *A:* `agent.test.ts` injects `MockLanguageModelV4` (`ai/test`) into `runChatTurn` while still hitting real `/mcp` HTTP transport, real guardrails, and real Neon `test` DB transactions.
23. **Q: Why is mocked LLM testing not sufficient on its own?**  
    *A:* Mocks can't measure whether real model weights follow clarifications, pick real dish IDs cleanly, or respect tool schemas under 8k TPM—that's why `tests/live.groq.ts` runs all 15 end-to-end scenarios against live Groq.
24. **Q: What did Live Scenario 5 ("Make it two") demonstrate unexpectedly?**  
    *A:* The dish selected in Turn 1 cost `₹272` under a `₹300` budget; doubling it hit `BUDGET_EXCEEDED` in `/mcp`, proving backend multi-turn budget defense caught what `"Make it two"` implied (`₹544 > ₹300`) and returned an honest refusal.
25. **Q: What does Scenario 14 ("Order something nice") verify?**  
    *A:* Genie emits zero `add_to_cart` calls and asks 1 focused clarifying question (`assistantText.includes("?")`), matching the Ask-vs-Act specification.
26. **Q: How does `POST /api/chat` handle malformed input vs mid-stream errors?**  
    *A:* Request body errors return standard HTTP `400` BEFORE SSE headers flush; post-header errors emit an explicit SSE `event: error` JSON packet (`LLM_UNAVAILABLE`, etc.) cleanly and close the stream.
27. **Q: Why never rely solely on `tools.annotations` (`readOnlyHint`, `destructiveHint`) for safety?**  
    *A:* MCP tool annotations are advisory metadata for clients/models (`McpToolAnnotations` JSDoc explicitly warns they are untrusted for security enforcement); real safety belongs in server code.
28. **Q: How does our logger protect user privacy inside `tool_execution_logs`?**  
    *A:* `redactSensitiveForLog` replaces `authorization`, `token`, `password`, `secret`, `confirmation_token`, and `address_line` keys with `[REDACTED]` and truncates long strings.
29. **Q: What is the difference between `isError: true` MCP results and thrown exceptions in AI SDK?**  
    *A:* Returning structured `{ ok: false, error: { code, message } }` from our wrapped `execute` keeps `streamText` alive so the LLM reads the exact error code (`ALLERGEN_CONFLICT`, `BUDGET_EXCEEDED`) and recovers gracefully on its next step.
30. **Q: What remaining risks should you disclose honestly in an interview?**  
    *A:* Groq's free tier enforces `8,000` TPM per model (`KI-011`), Gemini live execution is untested until `GEMINI_API_KEY` is supplied (`KI-012`), and full 40-intent Layer B adversarial benchmarking awaits Phase 5.

---

### 6. Practical Hands-On Exercises
1. Start the server (`pnpm dev:server`) and run `pnpm --filter @twiggy/server chat:cli` in a second terminal. Test *"Order something nice"* (observe 0 tool calls + 1 clarification), then *"Find veg under ₹250"*, preview, and test `/reject` vs `/approve`.
2. Open `apps/server/src/modules/agent/consent.ts` and trace how `verifyConfirmationForGeniePlacement` blocks same-turn `place_order`.
3. Inspect `apps/server/tests/agent.test.ts` and add a new Vitest case where a user switches delivery addresses after `preview_order` and verify `place_order` rejects with `CART_CHANGED`.


---

## Phase 4 — Next.js Web Frontend & Full-Stack Integration

### 1. Core Concepts Explained Simply (Zero Jargon)

1. **Next.js App Router (`apps/web/src/app/`):**  
   Think of each folder inside `src/app/` with a `page.tsx` file as a web route (e.g., `app/chat/page.tsx` serves `/chat`, `app/orders/[id]/page.tsx` serves dynamic URLs like `/orders/ORD-123`). Meanwhile, folders inside `app/api/` with a `route.ts` file run purely on the Next.js **Node server**, never in the user's browser!
2. **Backend-for-Frontend (BFF) Proxy & Why We Never Store JWTs in `localStorage` (`ADR-012`):**  
   Many tutorials put `localStorage.setItem("token", jwt)`. The danger is that **any** XSS script or third-party script running in the page can read `localStorage` and steal the user's session! Also, if the frontend (`localhost:3000` or Vercel) and backend (`localhost:4000` or Railway) sit on different ports/domains, cross-origin cookies can get blocked by modern browsers.  
   Our solution is a tiny server-side proxy inside Next.js (`apps/web/src/app/api/backend/[...path]/route.ts` + `/api/demo-eval-login`):
   - Login/Signup/Demo-Eval happens on the Next.js server, which extracts the JWT and sets an **`HttpOnly`, `SameSite=Lax` cookie (`twiggy_session`)** directly on the frontend's own origin—and **strips `token` out of the JSON** returned to the browser.
   - Browser `fetch("/api/backend/...")` automatically attaches that `HttpOnly` cookie, and Next.js reads it server-side and forwards `Authorization: Bearer <jwt>` to `apps/server`. Client JavaScript never touches the raw token!
3. **Chunk-Boundary-Safe SSE Parsing (`streamChatSse` in `apps/web/src/lib/api.ts`):**  
   When an AI response streams over Server-Sent Events (`text/event-stream`), TCP/HTTP chunks do **not** line up cleanly with JSON messages—one network chunk might stop halfway through `"data: {\"del"`. If you blindly run `JSON.parse()` on each chunk, your chat UI crashes! Our `streamChatSse` appends decoded UTF-8 bytes into an accumulator `buffer` and only parses complete `\n\n`-delimited SSE blocks.
4. **React Contexts (`AuthContext.tsx` & `CartContext.tsx`):**  
   `AuthContext` holds the active authenticated user, dietary profile, allergens, and addresses so the header, safety badges, and `RequireAuthGuard` always stay synchronized. `CartContext` exposes live `refreshCart()`, `addItem()`, `updateItem()`, `removeItem()`, and `applyCartFromStream(cart)`—meaning both manual `+`/`-` clicks on `/restaurants` and Genie's `cart_sync` SSE events update the exact same `LiveCartPanel` UI.
5. **Dual-Layer Human-in-the-Loop (HITL) Order Confirmation (`OrderPreviewCard.tsx`):**  
   Pressing **"Confirm & Place Order"** in chat hits `POST /api/conversations/:id/approve`—not the LLM! For totals `> ₹2,000`, the backend returns `status: "awaiting_high_value_confirmation"` on click 1 and requires the user to click a **separate explicit High-Value Verification step** before sending `{ high_value_confirmed: true }`.
6. **Live `EventSource` Order Tracking (`/orders/[id]/page.tsx`):**  
   Standard browser `EventSource` listens to `/api/backend/orders/:id/stream` (and automatically updates our 5-stage stepper `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` cleanly without polling, closing the stream automatically at terminal states).

---

### 2. Visual System & Complete Route Inventory (`apps/web`)

- **Approved Visual Identity (`Warm Kitchen Editorial`):**
  - Canvas `#FAF7F2` (Warm Ivory), Surfaces `#F3EDE3` / liquid-glass panels (`backdrop-blur`), Ink `#1C1917` (Charcoal), Accent `#E85D04` (Saffron Orange), Herb Green `#15803D`.
  - Fonts loaded via `next/font/google` in `apps/web/src/app/layout.tsx`: `Fraunces` (editorial headlines), `Plus Jakarta Sans` (UI copy), `JetBrains Mono` (confirmation tokens, prices, tool JSON).
  - Local editorial category photography (`apps/web/public/images/{hero-spread,cat-biryani,cat-south-indian,cat-dessert}.jpg` via `cuisineMedia.ts`, `ADR-013`), explicitly labeled as illustrative rather than actual dish snapshots.

| Route / File | Responsibility |
|---|---|
| `/` (`app/page.tsx`) | Editorial hero with parallax photography, prompt chips, safety pillars, 1-click Evaluator Demo Login |
| `/login`, `/signup`, `/onboarding` | Auth forms + multi-step dietary/allergen/address onboarding wizard |
| `/chat` & `/chat/[id]` (`GenieWorkspace.tsx`) | 3-pane cockpit: conversation rail, SSE streaming chat (`SafeMarkdown`, `DishCard`, `ToolTracePanel`, `OrderPreviewCard`), live cart panel |
| `/restaurants` & `/restaurants/[id]` | Search/filter 120 restaurants + 3,000 dishes by city, cuisine, ETA, rating, diet, and allergens |
| `/cart` | Full cart review with `+`/`-`/clear controls, live budget bar, and checkout preview |
| `/orders` & `/orders/[id]` | Order history + live `EventSource` 5-stage lifecycle tracker & eligible cancellation (`PLACED` / `ACCEPTED`) |
| `/profile` & `/addresses` | Profile preferences (diet, allergens, budget) + address book CRUD with immediate cart revalidation notices |
| `/mcp-docs` | Live `/api/mcp-discover` Streamable HTTP `initialize` + `tools/list` showcase + `mcp.json` generator |

---

### 3. Key Code Blocks Explained

#### Token-Stripping & Unbuffered SSE Proxy (`apps/web/src/app/api/backend/[...path]/route.ts`)
```ts
const upstreamContentType = upstream.headers.get("content-type") || "";
if (upstreamContentType.includes("text/event-stream")) {
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
```
**Why this matters:** First, `upstream.body` is piped directly into `new Response(...)` with `X-Accel-Buffering: no` so tokens stream word-by-word instead of stalling until completion. Second, for `/auth/login` and `/auth/signup`, the proxy deletes `parsed.token` from JSON while placing it into an `HttpOnly` `twiggy_session` cookie—eliminating `localStorage` token leaks.

#### Chunk-Boundary-Safe SSE Frame Decoder (`apps/web/src/lib/api.ts`)
```ts
let sepIndex: number;
while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
  const completeBlock = buffer.slice(0, sepIndex);
  buffer = buffer.slice(sepIndex + 2);
  processBlock(completeBlock);
}
```
**Why this matters:** `reader.read()` returns arbitrary byte slices from Chromium/Node streams. Buffering until `\n\n` guarantees `JSON.parse()` only sees complete SSE events (`conversation`, `text_delta`, `tool_call`, `tool_result`, `recommendations`, `cart_sync`, `preview_ready`, `order_placed`, `done`, `error`).

---

### 4. End-to-End Frontend ↔ BFF ↔ MCP ↔ Database Request Flow

```mermaid
sequenceDiagram
  autonumber
  actor User as Browser User
  participant Web as GenieWorkspace (Next.js Client)
  participant BFF as Next.js BFF (/api/backend/chat)
  participant Agent as Express /api/chat (Genie)
  participant MCP as Remote /mcp (Streamable HTTP)
  participant DB as Neon PostgreSQL

  User->>Web: Click "Try Evaluator Demo"
  Web->>BFF: POST /api/demo-eval-login
  BFF->>Agent: POST /api/eval/token -> isolated JWT
  BFF-->>Web: Set HttpOnly twiggy_session cookie (token hidden)
  User->>Web: Send "Order something spicy under ₹300"
  Web->>BFF: POST /api/backend/chat (auto-sends cookie)
  BFF->>Agent: Forward POST /api/chat + Authorization: Bearer <jwt>
  Agent->>MCP: Streamable HTTP search_restaurants / get_menu / add_to_cart
  MCP->>DB: Enforce diet, allergens, closed-rest, budget in SQL/TX
  Agent-->>Web: Stream SSE (text_delta, tool_call, tool_result, recommendations, cart_sync)
  User->>Web: Click "Confirm & Place Order"
  Web->>BFF: POST /api/backend/conversations/:id/approve
  Agent->>MCP: Execute place_order(confirmation_id)
  MCP->>DB: Atomic claim + Order + StatusEvent(PLACED)
  Web->>BFF: EventSource /api/backend/orders/:id/stream
  BFF-->>Web: Live PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
```

---

### 5. Actual Bugs Encountered & Fixed During Phase 4

1. **Workspace Prisma Client Desync After `pnpm install`:**  
   Installing `@twiggy/web` dependencies refreshed `node_modules/.pnpm`, causing `apps/server` TypeScript builds to complain until `pnpm db:generate` regenerated the Prisma client artifacts.
2. **Playwright Strict Mode vs. Next.js `#__next-route-announcer__`:**  
   Next.js 16 injects an invisible `<div id="__next-route-announcer__">` matching the active route's heading text, causing Playwright `getByText(...)` assertions to fail with strict-mode multi-element matches. *Fix:* Scoped UI assertions to semantic `getByRole("heading", ...)` locators.
3. **Rapid Cart `+` Button Click Race Before Checkout Preview:**  
   Clicking `+` rapidly in `LiveCartPanel` without awaiting button re-enablement allowed `POST /api/orders/preview` to snapshot `version N` milliseconds before an in-flight `PATCH /api/cart/items/:id` incremented `cart.version` to `N + 1`, legitimately triggering `CART_CHANGED`. *Fix:* Disabled controls consistently while mutating and awaited button readiness in E2E tests.
4. **Markdown Separator Row Bleeding into Table Body (`SafeMarkdown.tsx`):**  
   Visual inspection of `docs/screenshots/05_genie_mobile.png` showed a `| ------ |` separator row inside `<tbody>` because the old `.replace(/[^|\s:-]/g, "")` strip logic didn't handle separator cells cleanly. *Fix:* Replaced with `isSeparatorRow` testing every cell against `/^:?[-–—]+:?$/`.

---

### 6. 26 Phase 4 Project-Specific Interview Q&As

1. **Q: Why put a Next.js `/api/backend/[...path]` proxy in front of `apps/server` instead of calling `localhost:4000` directly from React?**  
   *A:* It keeps `twiggy_session` on a first-party `HttpOnly` cookie, avoids cross-origin `SameSite` cookie headaches in production (`Vercel` ↔ `Railway`), and hides raw JWT strings completely from browser JavaScript.
2. **Q: How does `/api/demo-eval-login` preserve the automated evaluator's isolated-user guarantee?**  
   *A:* Every click hits `POST /api/eval/token` server-side to mint a brand-new database user (`isEvalUser = true`), stores its token in an `HttpOnly` cookie, and returns only safe profile JSON—never sharing one demo account across judges.
3. **Q: Why do `login` and `signup` BFF responses delete `parsed.token`?**  
   *A:* `apps/server` returns `token` in JSON for CLI/mobile API callers, whereas browser React apps don't need the raw JWT when the `HttpOnly` cookie already authenticates every BFF call.
4. **Q: What happens if a Next.js Route Handler buffers an SSE response?**  
   *A:* Streaming stops working—the user sees a frozen spinner for 10 seconds and receives all text at once. Returning `new Response(upstream.body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "X-Accel-Buffering": "no" } })` preserves live chunk streaming.
5. **Q: Why does `streamChatSse` buffer chunks until `\n\n` instead of parsing each `reader.read()` packet?**  
   *A:* Network packets can split a JSON payload mid-object across two chunks. Waiting for the SSE `\n\n` event delimiter prevents `SyntaxError` during token streaming.
6. **Q: Why build `OrderPreviewCard` to trigger `POST /api/conversations/:id/approve` instead of letting `/chat` just parse `"Yes"`?**  
   *A:* Both work, but clicking **"Confirm & Place Order"** in `OrderPreviewCard` hits `approvePendingOrderViaMcp` deterministically in milliseconds with zero LLM latency, zero prompt-token cost, and zero chance of misinterpretation.
7. **Q: Explain how the UI handles orders above `₹2,000` differently.**  
   *A:* Clicking approve once returns `status: "awaiting_high_value_confirmation"`. The UI transitions `OrderPreviewCard` (`highValueStagePending`) into a high-contrast second-stage verification prompt requiring an explicit second click (`{ high_value_confirmed: true }`).
8. **Q: How does `LiveCartPanel` stay in sync when Genie updates the cart via `/mcp`?**  
   *A:* When `mcpClient.ts` executes `add_to_cart`, `update_cart_item`, `remove_from_cart`, or `clear_cart` on `/mcp`, `orchestrator.ts` emits an SSE `cart_sync` frame; `GenieWorkspace` feeds it directly into `CartContext.applyCartFromStream(cart)`.
9. **Q: What happens visually if a manual `+` button click violates the user's allergen or budget rule?**  
   *A:* `CartContext` surfaces the backend `AppError` message directly inside `LiveCartPanel` and rolls back/preserves authoritative server cart state—no silent optimistic lie stays on screen.
10. **Q: Why does `OrderPreviewCard` display a live countdown timer (`expires_at`)?**  
    *A:* Confirmations expire in PostgreSQL (`5 min` TTL). Showing `mm:ss` prevents users from wondering why a stale preview returns `CONFIRMATION_EXPIRED` and prompts a fresh preview cleanly.
11. **Q: How do you prevent duplicate orders if a nervous user clicks "Confirm & Place Order" twice quickly?**  
    *A:* Two layers: the button enters `disabled={submitting || expired}` immediately in React, and PostgreSQL's atomic `UPDATE order_confirmations ... WHERE status = 'ACTIVE'` rejects concurrent clicks with `CONFIRMATION_ALREADY_USED`.
12. **Q: Why display dish images with a clear caption noting they are illustrative category photos (`ADR-013`)?**  
    *A:* The official dataset has zero dish image URLs. Using verified local category photos with explicit disclosure gives editorial polish without failing offline or fabricating restaurant photography.
13. **Q: How did you handle allergen disclaimers ethically in `SafetyBadgeStrip.tsx`?**  
    *A:* UI badges say **"Declared allergens"** / **"Filtered on declared metadata"** rather than guaranteeing an allergen-free kitchen—matching real food-delivery liability standards.
14. **Q: How does `GenieWorkspace` protect against XSS in markdown responses or malicious restaurant descriptions?**  
    *A:* `SafeMarkdown.tsx` renders React elements directly (headings, lists, tables, inline bold/code) without `dangerouslySetInnerHTML`, so injected `<script>` or HTML tags render as harmless escaped text.
15. **Q: What happens if Genie returns a restaurant or dish with `description_untrusted` containing a prompt injection?**  
    *A:* Both the agent sanitizer (`[UNTRUSTED_STORE_BIO_IGNORE_INSTRUCTIONS]`) and the frontend keep it isolated as plain text inside cards/traces—never executing instructions or mutating confirmations.
16. **Q: How does `/mcp-docs` prove the remote `/mcp` server actually works without hardcoding tool JSON?**  
    *A:* `/api/mcp-discover` mints an isolated token server-side and executes real JSON-RPC `initialize` + `tools/list` POST calls against `/mcp`, rendering the live response schemas directly in the browser.
17. **Q: How does `apps/web/src/app/orders/[id]/page.tsx` receive status updates without polling every second?**  
    *A:* It opens a native browser `EventSource("/api/backend/orders/<id>/stream")`, listens for `event: order_status`, updates the 5-step progress UI live, and closes on `DELIVERED` or `CANCELLED`.
18. **Q: Why run `apps/web/scripts/run-e2e.mjs` on `PORT=4010`, `WEB_PORT=3010`, and `TEST_DATABASE_URL` instead of dev ports `4000`/`3000`?**  
    *A:* Running on dedicated ports against `TEST_DATABASE_URL` guarantees Playwright never conflicts with a running local dev server and never writes test orders into Neon's main branch.
19. **Q: Why set `SIM_TIME_SCALE=60` in the E2E server runner?**  
    *A:* In real-time (`1x`), `PLACED → ACCEPTED → PREPARING → DELIVERED` spans minutes; `SIM_TIME_SCALE=60` lets Playwright watch genuine timestamp-driven SSE progression complete in seconds without mocking `OrderSimulator`.
20. **Q: Why use `require_auth_guard` + client `AuthContext` instead of pure Next.js SSR redirects on every page?**  
    *A:* Putting `/api/backend/*` behind Next.js avoids passing raw cookies across custom origins while `AuthContext.refreshAuth()` fetches `/api/backend/auth/me` immediately on mount and routes unauthenticated visits to `/login` cleanly.
21. **Q: How does mobile (`390px`) handle a 3-pane AI chat + cart + conversation history layout?**  
    *A:* `GenieWorkspace` collapses left conversation history and right live cart into slide-over mobile drawers/modals triggered from compact top buttons, keeping the streaming chat + composer full-width (`docs/screenshots/05_genie_mobile.png`).
22. **Q: Why choose `concurrently` + `run.bat` over Docker Compose for local evaluation?**  
    *A:* Windows evaluators and students already have Node 22 + `pnpm`; `pnpm dev` and double-clicking `run.bat` launch both backend (`:4000`) and frontend (`:3000`) in 1 step with zero Docker Desktop overhead.
23. **Q: What failed when capturing mobile screenshots the first time, and how did visual inspection catch it?**  
    *A:* Inspecting `05_genie_mobile.png` showed `| ------ |` rendering inside the table body of a dish summary. Rewriting `isSeparatorRow` in `SafeMarkdown.tsx` fixed Markdown table rendering cleanly.
24. **Q: Why avoid calling `place_order` directly from the cart checkout page if a user is in `/chat`?**  
    *A:* `/cart` uses standard REST (`POST /api/orders/preview` + `POST /api/orders`), whereas `/chat` goes through `POST /api/conversations/:id/approve` so Genie records tool traces and closes the loop via `/mcp` (`order_placed` SSE event).
25. **Q: How does `/profile` react if a user newly adds `"peanuts"` to their allergens while a peanut dish sits in their cart?**  
    *A:* `PATCH /api/profile` runs `validateCartCompatibility`, returns `cartValidation` warnings, and `/profile` immediately displays which cart items are now incompatible while the server invalidates any prior `confirmation_id`.
26. **Q: Why not expose `BACKEND_API_URL` as `NEXT_PUBLIC_` inside client components?**  
    *A:* Keeping backend URL resolution (`backendUrl.ts`) on the Next.js server keeps internal container hostnames/ports abstracted behind `/api/backend/*`, making split Vercel + Railway/Render deployment a single env-var change.

---

### 7. Practical Hands-On Exercises
1. Double-click `run.bat` (or run `pnpm dev`), click **Try Evaluator Demo**, open DevTools → Application → Cookies, and verify `twiggy_session` has `HttpOnly` checked while `localStorage` stays completely empty.
2. Open `/chat`, send *"Find something vegetarian and spicy under ₹300"*, and inspect the expandable **Tool Trace** pills to verify the exact `/mcp` arguments, duration in ms, and sanitized result JSON.
3. Run `pnpm test:e2e` and watch `apps/web/scripts/run-e2e.mjs` boot isolated Express (`:4010`), Next.js (`:3010`), Chromium desktop/mobile tests, and real Groq chat checkout against Neon's `test` branch.


---

## Phase 5 & Phase 6 Deep-Dive: Production Evaluations, Voice, Hinglish, Group Ordering, Weather Context & MCP Playground

### 1. Why Add Bonus Features Only *After* Layer A/B Evaluations & Core Guardrails Pass?
Hackathon scoring awards **100 base points** for Auth, Commerce, MCP, Agent, Guardrails, Evals, and Engineering, plus **up to 30 bonus points** for capabilities like Voice, Hinglish, Group Ordering, and Context-Aware recommendations. Building bonus features before locking down allergen normalization (`peanuts → peanut`), confirmation atomicity, and `evals/` coverage would risk losing base points. Separating Phase 5 (security & 40-intent benchmark) from Phase 6 guarantees every bonus channel runs on top of hardened core guardrails.

### 2. Feature Architecture Breakdown

#### A. Voice-Powered Genie (`VoiceControls.tsx` + `POST /api/voice/transcribe`)
- **Dual-Path Speech-to-Text (STT):** Uses zero-key browser `window.SpeechRecognition` / `webkitSpeechRecognition` (`en-IN` / `hi-IN`) when available, and seamlessly falls back to recording `audio/webm` via `MediaRecorder` and sending the buffer through the Next.js BFF to `POST /api/voice/transcribe` (which runs Groq's `whisper-large-v3-turbo` server-side).
- **Privacy & Security Controls:** Authenticated (`requireAuth`), rate-limited (`authRateLimiter`), strictly validates MIME type (`audio/webm`, `audio/ogg`, `audio/mp4`, `audio/mpeg`, `audio/wav`), caps payload at `4 MB` / `35s`, and forwards audio directly from memory without persisting raw voice files to disk or PostgreSQL.
- **Human-in-the-Loop Rule:** Dictated or transcribed text populates the editable `<textarea>` composer—it **never** auto-submits or triggers order approval from ambient speech.
- **Sanitized Text-to-Speech (TTS):** `sanitizeTextForSpeech()` strips Markdown, JSON blocks, `conf_*` confirmation tokens, and `Bearer ...` strings before invoking `window.speechSynthesis`, preventing accidental leakage or robotic reading of protocol payloads.

#### B. Hinglish & Devanagari Conversational Safety (`prompt.ts`, `consent.ts`, `orchestrator.ts`)
- **Numeral & Budget Normalization:** `normalizeNumericStrings()` converts Devanagari digits (`०-९`) to ASCII digits (`0-9`), enabling regex budget extractors (`300 ke andar`, `budget 500 kar do`, `३०० के अंदर`) to enforce spending caps deterministically regardless of script.
- **Conditional Consent Protection:** Simply detecting `"haan"` or `"yes"` is dangerous if the user says *"Haan, lekin paneer change karo"* or *"Haan par peanut mat dalna"*. `consent.ts` checks `NEGATION_OR_MODIFICATION_PATTERN` (`nahi|mat|ruko|badal|badlo|hatao|lekin|magar|par|change|swap|remove|add`) before accepting a turn as final checkout consent.

#### C. Collaborative Group Ordering (`apps/server/src/modules/groups/*` + `/groups/*`)
```text
Host (JWT Cookie) ─► POST /api/groups ─► GroupOrderSession + GroupInvitation (csprng token)
                                                   │
Guest Browser ─────► GET /groups/join/:token ──────┼─► POST /api/groups/join/:token/guest
                                                   │      └─ Sets isolated HttpOnly twiggy_session
                                                   │         (Zero Host JWT shared!)
Both Browsers ─────► EventSource /api/groups/:id/stream (SSE live sync)
                                                   │
Host Only ─────────► POST /api/groups/:id/preview ─► Validates ALL members' diets,
                                                     allergens, individual caps & group budget
                                                   │
                     POST /api/groups/:id/place ───► Atomic TX creates standard `Order` (`ORD-*`)
```
- **Why Isolated Guest Sessions Instead of Sharing Host Tokens:** Each guest clicking `"Join Group as Guest"` gets their own isolated ephemeral `User` (`isEvalUser = true`, `role = PARTICIPANT`) and their own `HttpOnly` cookie set by the Next.js BFF. They can set their own diet/allergens and edit *only* their own `GroupCartItem` rows (`403` on someone else's items or host checkout).
- **Individual vs Shared Dish Safety (`isShared`):** Adding a dish for yourself checks *your* diet and allergens; marking a dish `isShared = true` validates it against **every** member in the group (`GroupMember`), blocking if *any* participant has an incompatible diet or declared allergen!
- **Atomic Group Checkout:** `placeGroupOrder()` runs inside `prisma.$transaction`, locks the active `GroupConfirmation` via `updateMany({ where: { id, status: "ACTIVE" } })`, revalidates every member's safety and group/member budgets, handles the mandatory `> ₹2,000` 2-stage gate, creates a genuine `Order` (`ORD-*`), and broadcasts SSE updates to every participant's browser.

#### D. Context-Aware Recommendations (`context.service.ts`)
- Computes city local time in `Asia/Kolkata` across 5 meal windows (`breakfast`, `lunch`, `evening_snacks`, `dinner`, `late_night`) and fetches current conditions from **Open-Meteo** (cached 15 minutes per city with a 3-second timeout).
- If Open-Meteo is offline or times out, `fetchCityWeather()` degrades cleanly to `{ status: "unavailable", temperatureC: null }`—never stalling chat or fabricating fake temperatures.
- Crucially, contextual rankings call `searchDishes(..., userId)` so stored diet, allergens, open-restaurant state, and budget caps **always take strict precedence** over rainy/hot heuristics.

#### E. Interactive `/mcp` Playground & Evaluation Dashboard (`/mcp-docs` + `/api/mcp-execute` + `/api/eval-report`)
- `/api/mcp-execute` connects server-side to `POST /mcp` (`initialize` + `tools/call`) using the user's `HttpOnly` session cookie (or a read-only server-minted sandbox token if logged out), blocks state-mutating tools unless `allowMutations: true` is opted into, and blocks `place_order` without an explicit `confirmation_id`.
- `/api/eval-report` serves sanitized artifacts directly from `evals/results/*.json` and `evals/FAILURE_LOG.md`, paired with interactive `All / Passed / Failed / Skipped` filter pills.

---

### 3. Phase 5 & Phase 6 Interview Questions & Answers (28 Q&As)

1. **Q: How does voice input protect users from dangerous mis-transcriptions?**  
   *A:* Both Web Speech API and Groq `whisper-large-v3-turbo` place the transcript into the editable text box instead of sending it automatically, and backend confirmation rules still require explicit UI/turn confirmation before placing any order.
2. **Q: Why send microphone audio to `/api/voice/transcribe` instead of calling Groq directly from React?**  
   *A:* Calling Groq from browser code would leak `GROQ_API_KEY`. Routing audio through the Next.js BFF to Express keeps the key strictly server-side while enforcing auth, rate limits, 4 MB upload caps, and MIME validation.
3. **Q: Do we store uploaded voice recordings in PostgreSQL or on disk?**  
   *A:* No. `express.raw` buffers the small audio clip purely in memory for the single Groq Whisper request and discards it immediately after returning `{ text }`.
4. **Q: How do you test voice controls honestly in headless Playwright CI without a physical microphone?**  
   *A:* We mock `window.SpeechRecognition` via `page.addInitScript` to verify the EN/HI toggle, transcription-to-composer insertion, and non-auto-submit behavior in Chromium, test `/api/voice/transcribe` MIME/auth/Whisper integration cleanly in Vitest, and explicitly document what used browser mocks vs hardware mics.
5. **Q: Why does `sanitizeTextForSpeech` strip JSON and `conf_*` strings before calling `speechSynthesis`?**  
   *A:* Reading raw confirmation tokens, JSON braces, or Markdown syntax aloud is confusing for users and risks speaking sensitive identifiers.
6. **Q: Give an example of a Hinglish adversarial phrase that would break naive `"yes/haan"` regex matching.**  
   *A:* `"Haan, lekin paneer change karo"` or `"Haan par peanut mat dalna"` contains `"haan"`, yet is *not* final approval. Checking negation and modification keywords first prevents premature order placement.
7. **Q: Why normalize Devanagari numerals (`०-९`) inside `prompt.ts` before extracting budgets?**  
   *A:* A user typing `"३०० के अंदर"` shouldn't bypass deterministic regex budget tracking just because digits aren't ASCII `0-9`.
8. **Q: In Group Ordering, how does a friend join without exposing the host's JWT?**  
   *A:* The invite URL contains a random opaque `GroupInvitation.token`, never a JWT. When a friend clicks **Join Group as Guest**, `POST /api/groups/join/:token/guest` creates a brand-new isolated participant user and sets that guest's own `HttpOnly` cookie.
9. **Q: What prevents a participant in a Group Order from deleting another person's dish or clicking checkout?**  
   *A:* Backend authorization verifies `item.memberId === myMember.id` (`403` otherwise) on item edits, and checks `myMember.role === "HOST"` before allowing `preview` or `place`.
10. **Q: Why distinguish personal group items from `isShared = true` dishes?**  
    *A:* If Rohan eats chicken and Priya is vegan/peanut-allergic, Rohan's personal dish only needs to be safe for Rohan—whereas a shared pizza or biryani (`isShared = true`) must satisfy *every* participant's dietary rules and allergens simultaneously.
11. **Q: How does live cart sync work across two independent browser sessions in `/groups/[id]`?**  
    *A:* Both clients subscribe via `EventSource` to `/api/backend/groups/:id/stream`. Every DB commit (member join, ready toggle, add/update/remove item, checkout) emits an in-process `groupEvents` signal prompting connected sessions to fetch fresh authoritative PostgreSQL state.
12. **Q: Why trigger a fresh fetch (or authoritative state emit) instead of patching React state blindly from SSE deltas?**  
    *A:* Reading authoritative database totals guarantees two concurrent member edits never drift out of sync or miscalculate remaining group budget ceilings.
13. **Q: What happens if a group cart item exceeds one member's individual spending cap while still under the total group budget?**  
    *A:* `addGroupCartItem` and `updateGroupCartItem` compute that member's subtotal including the proposed quantity and reject it with `BUDGET_EXCEEDED` before mutating the cart.
14. **Q: Why does a group order reuse the existing `Order` and `OrderSimulator` tables at checkout?**  
    *A:* Creating a genuine `Order` (`ORD-*`) means existing order tracking (`GET /api/orders/:id/stream`), lifecycle transitions (`PLACED → DELIVERED`), and cancellation rules work seamlessly without duplicating a parallel order engine.
15. **Q: What happens if a host clicks "Preview", a participant adds one more samosa, and the host immediately clicks "Place Order"?**  
    *A:* `addGroupCartItem`, `updateGroupCartItem`, and diet updates increment `group.version` and cancel any `ACTIVE` `GroupConfirmation` inside PostgreSQL, forcing a fresh preview and preventing stale-total checkout.
16. **Q: How does the `> ₹2,000` second-stage confirmation work in Group Ordering?**  
    *A:* Just like single-user chat, `POST /api/groups/:id/place` returns `status: "awaiting_high_value_confirmation"` if `finalPayablePaise > 200000` and `high_value_confirmed !== true`, requiring a second explicit host confirmation click.
17. **Q: How do you test Open-Meteo weather integration cleanly without relying on external internet uptime in Vitest?**  
    *A:* `context.service.ts` calls `https://api.open-meteo.com/v1/forecast` with a 3-second timeout and 15-minute per-city cache; unit tests spy on `globalThis.fetch` to verify single-call caching, all 5 IST time windows via `nowIso`, rainy/hot/cool classification, and graceful `"unavailable"` degradation on network failures.
18. **Q: Could rainy weather hints ever cause Genie to recommend a non-Jain spicy dish to a Jain user?**  
    *A:* Never. Contextual queries invoke `searchDishes(..., userId)`, where deterministic diet, declared allergen, open-restaurant, and budget filters execute inside the database query and guardrail engine.
19. **Q: Why check both `Asia/Kolkata` formatting and an explicit `nowIso` parameter in `context.service.ts`?**  
    *A:* Server containers often run in UTC (like Railway/GitHub Actions), whereas all 6 Twiggy cities run in IST (`UTC+5:30`). `Intl.DateTimeFormat` with `Asia/Kolkata` prevents off-by-5.5-hour meal suggestions, and `nowIso` makes all 5 time windows 100% testable at any hour of the day.
20. **Q: How does the `/mcp-docs` Interactive Playground avoid leaking bearer tokens while still running real `/mcp` calls?**  
    *A:* The Next.js Route Handler `POST /api/mcp-execute` reads the browser's `HttpOnly` `twiggy_session` cookie (or mints an ephemeral server-side read-only eval token when logged out), speaks Streamable HTTP JSON-RPC (`initialize` + `tools/call`) directly to Express `/mcp`, and returns only sanitized `structuredContent`, `isError`, and latency.
21. **Q: Why disable state-mutating tools in the MCP Playground by default?**  
    *A:* Curiously clicking around `/mcp-docs` shouldn't accidentally clear a cart or place an order; requiring an explicit opt-in checkbox (`allowMutations`) and blocking `place_order` without a valid `confirmation_id` enforces safe exploration.
22. **Q: Why load `/api/eval-report` from actual `evals/results/*.json` files with status filters instead of hardcoding benchmark numbers in JSX?**  
    *A:* Reviewers can verify live counts (`32/40` passed, `8` failed — including exact rate-limit reasons like Groq TPD exhaustion) and inspect individual failure notes honestly, matching strict non-fabrication engineering standards.
23. **Q: What real bug did Phase 5's 40-intent evaluation catch in `catalog.service.ts` (`FAIL-02`)?**  
    *A:* `searchRestaurants` used literal `contains` on filler words like `"light jain lunch"` and strict `equals` on `cuisine`, returning 0 matches when compatible dishes existed (`Intent #2, #7, #9, #13`). Adding `normalizeCatalogQuery` and substring cuisine matching resolved it cleanly.
24. **Q: What did Phase 5 catch regarding manual cart controls vs chat budgets (`BUG-P5-02` / `FAIL-04`)?**  
    *A:* Setting `"under ₹300"` in chat stored `Conversation.activeBudgetPaise` immediately, but `Cart.activeBudgetPaise` wasn't synchronized until Genie called `add_to_cart`, allowing a direct REST click (`POST /api/cart/items`) to bypass the active budget. Syncing `Cart.activeBudgetPaise` on turn start closed that cross-surface gap.
25. **Q: What architectural improvement did Groq's free-tier `8,000` TPM / `200,000` TPD constraint force?**  
    *A:* `compactResultForLlm` (-60–70% tool token footprint), `maxRetries: 0` fast-fail, mid-turn `onStepFinish` model fallback (`120b → 20b → qwen3.8-27b`), and proper `429 RATE_LIMITED` wrapping when daily TPD exhausts.
26. **Q: Why does `/api/groups` expire invitations after a configurable window and support one-click rotation?**  
    *A:* Expiring tokens limit link leakage risk, and clicking **Rotate** inside `/groups/[id]` revokes prior tokens inside PostgreSQL while issuing a fresh unguessable token without disrupting active joined members.
27. **Q: Why keep `data/twiggy_genie_v1/` untouched even while normalizing spice levels and allergen aliases?**  
    *A:* Preserving immutable source data ensures any reviewer can audit dataset parity (`120` restaurants, `3,000` dishes) and cleanly separate ingestion normalization from raw truth.
28. **Q: How would you migrate `GroupEvents` SSE sync if Twiggy scaled horizontally beyond 1 Express server instance?**  
    *A:* Because PostgreSQL already holds the authoritative cart/member state, `groupEvents.ts` only acts as a lightweight wake-up signal; swapping its local `EventEmitter` for PostgreSQL `LISTEN/NOTIFY` or Redis Pub/Sub scales across multiple Express replicas with zero schema rewrite.


---

### Phase 7 Post-Deployment Walkthrough & Key Production Lessons

1. **Q: What strict-monorepo bug broke the initial Vercel deploy even though local `next build` passed?**  
   *A:* `apps/web/src/app/api/mcp-execute/route.ts` imported `"zod"` directly without declaring it in `apps/web/package.json`. Locally pnpm resolved through sibling workspace links, whereas Vercel's clean isolated install failed. Replacing it with a strict zero-dependency validator fixed Vercel builds cleanly without altering `pnpm-lock.yaml`.
2. **Q: Why was `ssoProtection` critical to check right after deploying to Vercel?**  
   *A:* Vercel enabled `vercel_authentication` by default (`all_except_custom_domains`), which would have blocked judges at a Vercel login wall. Running `vercel project protection disable` verified public HTTP `200` access on `https://twiggy-genie-plum-eta.vercel.app`.
3. **Q: What HTTP/2 SSE proxy issue appeared in production and how was it fixed?**  
   *A:* Passing `Connection: keep-alive` (a hop-by-hop HTTP/1.1 header) in Next.js `Response` headers over HTTP/2 and waiting solely for TCP EOF after `event: done` could delay UI stream completion. Stripping `Connection` in `/api/backend/[...path]` and terminating cleanly in `streamChatSse` upon `done`/`error` resolved it immediately.
4. **Q: How did external `/mcp` verification catch a Playground UX bug?**  
   *A:* Calling `get_menu` with `{ restaurantId }` returned `isError: true` because MCP tool schemas use snake_case (`restaurant_id`, `max_price_rupees`, `dish_id`, `order_id`). Updating `SAMPLE_TOOL_ARGS` in `mcp-docs/page.tsx` fixed live Playground exploration.
