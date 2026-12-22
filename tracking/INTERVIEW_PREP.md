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
