# 15 — REST API Contract, ETA Formula & Order Simulator

## 1. Automated Evaluator Endpoint (Non-Negotiable Contract)

### `POST /api/eval/token`
- **Auth:** Public (no login, no admin key, no CAPTCHA).
- **Rate Limit:** 120 req/min per IP (protects against abuse while allowing rapid 40-intent or 15-task judge suites).
- **Request Schema (Zod):**
  ```json
  {
    "diet": "veg | jain | eggetarian | nonveg",
    "allergens": ["peanuts"],
    "city": "Bengaluru",
    "budget": 500
  }
  ```
  - `diet`: required enum (`veg`, `jain`, `eggetarian`, `nonveg`).
  - `allergens`: optional array of strings (default `[]`, max 20 items); normalized via allergen alias mapper (`"peanuts"` → `"peanut"`).
  - `city`: required string matching one of the 6 dataset cities (case-insensitive normalized: `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`).
  - `budget`: optional positive number in rupees (converted to `defaultBudgetPaise = Math.round(budget * 100)`).
- **Behavior:**
  1. Creates a fresh isolated `User` (`isEvalUser = true`, `expiresAt = NOW() + 7 days`), `UserProfile`, and default `UserAddress` centered in the requested city (using verified dataset city centroids below).
  2. Mints a signed JWT bearer token (`24h` TTL) linked via `auth_sessions` (`tokenKind = "eval"`).
- **Response (`200 OK`):**
  ```json
  {
    "token": "<signed-jwt-bearer-token>"
  }
  ```
- **Error (`400 Bad Request`):** Standard `{ error: { code: "INVALID_INPUT", message, details } }`.

#### Verified City Default Centroids (From Dataset Coordinate Means)
| City | Default `lat` | Default `lng` |
|---|---:|---:|
| Bengaluru | `12.9716` | `77.5946` |
| Mumbai | `19.0600` | `72.8800` |
| Delhi | `28.6200` | `77.2100` |
| Hyderabad | `17.3900` | `78.4800` |
| Pune | `18.5100` | `73.8700` |
| Chennai | `13.0700` | `80.2700` |

---

## 2. Standard REST Endpoints (`apps/server`)

### Health & Readiness
- `GET /health` → `{ status: "ok", service: "twiggy-server", timestamp }`
- `GET /ready` → `{ status: "ready", db: "connected", timestamp }` (or `503` if DB unreachable)

### Authentication (`/api/auth`)
- `POST /api/auth/signup` → `{ email, password, name, city, addressLine?, lat?, lng?, diet?, allergens?, defaultBudgetRupees? }` → Sets `HttpOnly` cookie + returns `{ token, expiresAt, user, profile, addresses }`.
- `POST /api/auth/login` → `{ email, password }` → Verifies Argon2id hash, sets `HttpOnly` cookie + returns `{ token, expiresAt, user, profile, addresses }`.
- `POST /api/auth/logout` → Revokes `auth_sessions.jti` and clears cookie.
- `GET /api/auth/me` → Returns current authenticated user, profile, and addresses (`401` if unauthenticated).

### Profile & Addresses (`/api/profile`, `/api/addresses`)
- `GET /api/profile` → Returns user profile, diet, normalized allergens, budget, and saved addresses.
- `PATCH /api/profile` → Update `name`, `diet`, `allergens`, `defaultBudgetRupees`, `preferredSpiceMax`. (Invalidates active `OrderConfirmation` and returns `cartValidation` if safety constraints change.)
- `GET /api/addresses` → List authenticated user's delivery addresses.
- `POST /api/addresses` → Add delivery address.
- `PATCH /api/addresses/:id` → Update address fields or default flag (invalidates active confirmation).
- `DELETE /api/addresses/:id` → Delete address (prevents deleting the sole remaining address).

### Restaurants, Menus & Dishes (`/api/restaurants`, `/api/dishes`)
- `GET /api/restaurants` → Query params: `city, query, cuisine, minRating, minPriceRupees, maxPriceRupees, maxEtaMinutes, minSpiceLevel, maxSpiceLevel, diet, allergens, includeClosed, includeIncompatible, sortBy, limit, offset`.
- `GET /api/restaurants/:restaurantId` & `GET /api/restaurants/:restaurantId/menu` → Restaurant details + filtered dishes annotated with `isSafeForUser`, `blockedReasons`, `estimatedEtaMinutes`.
- `GET /api/dishes/search` → Dish-level filtered search across restaurants.
- `GET /api/dishes/:dishId` → Single dish details + restaurant + ETA + safety check.

### Cart (`/api/cart`)
- `GET /api/cart`
- `POST /api/cart/items` (`{ dish_id, quantity, replace_cart_if_different_restaurant? }`)
- `PATCH /api/cart/items/:itemId` (`{ quantity }` — accepts `cartItemId` or `dish_id`)
- `DELETE /api/cart/items/:itemId`
- `DELETE /api/cart`

### Orders & Checkout (`/api/orders`)
- `POST /api/orders/preview` (`{ address_id?, max_budget_rupees? }`) → Returns preview + `confirmation_id`.
- `POST /api/orders` (`{ confirmation_id, high_value_confirmed? }`) → Places order atomically.
- `GET /api/orders` → User's order history.
- `GET /api/orders/:orderId` & `GET /api/orders/:orderId/status` → Syncs timestamp-driven simulator & returns order + timeline.
- `GET /api/orders/:orderId/stream` → **SSE (`text/event-stream`)** pushing live status updates until `DELIVERED` or `CANCELLED`.
- `POST /api/orders/:orderId/cancel` (`{ reason? }`) → Cancels if `PLACED` or `ACCEPTED`.

### Genie Chat & Conversations (`/api/chat`, `/api/conversations`) — Implemented Phase 3
- `GET /api/conversations` → List authenticated user conversations (`id`, `title`, `activeBudgetRupees`, `lastConfirmationToken`, `messageCount`, timestamps).
- `POST /api/conversations` → `{ title? }` → Create empty conversation (`201 Created`).
- `GET /api/conversations/:id` & `GET /api/conversations/:id/messages` → Conversation metadata + ordered messages + persisted `toolTraces`.
- `DELETE /api/conversations/:id` → Delete owned conversation (cascades messages/logs).
- `POST /api/conversations/:id/approve` → `{ confirmation_id?, high_value_confirmed? }` → Server-enforced 1-stage (≤ ₹2,000) or 2-stage (`> ₹2,000`) human approval controller executing `place_order` through `/mcp`.
- `POST /api/conversations/:id/reject` → `{ confirmation_id?, reason? }` → Invalidates pending confirmation without placing an order; keeps cart intact.
- `POST /api/chat` → `{ conversationId?, message, confirmToken?, highValueConfirmed? }` → Streams SSE (`event: <type>\ndata: <json>\n\n`): `conversation`, `text_delta`, `tool_call`, `tool_result`, `recommendations`, `cart_sync`, `preview_ready`, `order_placed`, `done`, `error`.

### Next.js BFF Proxy Routes (`apps/web/src/app/api/*`) — Phases 4 & 6 (`ADR-012`)
- `ALL /api/backend/[...path]` → Same-origin proxy forwarding requests and `twiggy_session` `HttpOnly` cookie to `apps/server/api/*`, stripping raw `token` fields from login/signup and group guest-join JSON responses while setting `twiggy_session` (`HttpOnly`, `SameSite=Lax`), and piping `text/event-stream` with zero buffering.
- `POST /api/demo-eval-login` → Server-side BFF call to `POST /api/eval/token` + `GET /api/auth/me`; sets isolated `HttpOnly` `twiggy_session` cookie and returns `{ authenticated, user, profile, addresses }` with zero JWT exposure to client JavaScript.
- `POST /api/mcp-discover` → Server-side BFF probe minting an isolated evaluator token and executing real Streamable HTTP JSON-RPC `initialize` + `tools/list` against `/mcp` for `/mcp-docs`.
- `POST /api/mcp-execute` → Authenticated/sandboxed `/mcp` JSON-RPC `tools/call` executor for `/mcp-docs` Interactive Playground (read-only default, `allowMutations` opt-in, no `place_order` bypass).
- `GET /api/eval-report` → Serves sanitized evaluation artifacts from `evals/results/*.json` and `evals/FAILURE_LOG.md` summaries.

### Phase 6 Bonus Backend Endpoints (`apps/server`)
- `POST /api/voice/transcribe` → Authenticated, rate-limited `express.raw` Groq Whisper (`whisper-large-v3-turbo`) proxy (4 MB / 35s cap, zero disk/DB audio persistence).
- `GET /api/recommendations/context` → Authenticated IST 5-slot meal cadence + cached Open-Meteo weather cue + safety-filtered `searchDishes` picks.
- `POST /api/groups`, `GET /api/groups`, `GET /api/groups/:id`, `GET /api/groups/:id/stream` (SSE), `POST /api/groups/:id/invite`, `GET /api/groups/invite/:token`, `POST /api/groups/join/:token`, `POST /api/groups/join/:token/guest`, `PATCH /api/groups/:id/me`, `POST /api/groups/:id/items`, `PATCH /api/groups/:id/items/:itemId`, `POST /api/groups/:id/preview`, `POST /api/groups/:id/place`.

---

## 3. Delivery ETA & Persistent Order Lifecycle Math

### ETA Formula
$$\text{ETA}_{\text{min}} = \text{prep\_minutes} + \text{travel\_minutes}$$
- **Preparation time:** For a single dish, `dish.prepMinutes`. For a multi-item cart, `Math.max(...items.map(i => i.dish.prepMinutes))` (dishes are prepared in parallel at the same single restaurant).
- **Distance:** Haversine great-circle distance $d_{\text{km}}$ between `(restaurant.lat, restaurant.lng)` and `(userAddress.lat, userAddress.lng)` multiplied by a `1.3` urban road-winding factor: $d_{\text{road}} = d_{\text{km}} \times 1.3$.
- **Travel time:** Assuming an average urban two-wheeler delivery speed of `22 km/h` + `4 min` pickup/handoff buffer:
  $$\text{travel\_minutes} = \text{Math.ceil}\left(\frac{d_{\text{road}}}{22} \times 60\right) + 4$$
- **Limitations:** Static Haversine road approximation; does not integrate live traffic APIs.

### Persistent Timestamp-Driven Order Simulator
At `placedAt` ($t_0$), `place_order` persists exact target timestamps in PostgreSQL (zero fragile `setTimeout` memory state!):
- `PLACED` at $t_0$
- `ACCEPTED` at $t_0 + 1\text{ min}$
- `PREPARING` at $t_0 + 3\text{ min}$
- `OUT_FOR_DELIVERY` at $t_0 + \max(4, \text{prepMinutes})\text{ min}$
- `DELIVERED` at $t_0 + \max(6, \text{estimatedMinutes})\text{ min}$

Whenever `track_order`, `GET /api/orders/:id`, `cancel_order`, or the SSE stream queries an active order, `syncOrderLifecycle(order)` computes all milestones with `target <= NOW()` and inserts missing `order_status_events` (`ON CONFLICT DO NOTHING`) + updates `orders.status` atomically. This guarantees **100% restart survival** across server restarts/deployments!
*(Optional accelerated simulator mode via env `SIM_TIME_SCALE=1` default, or higher multiplier in automated lifecycle tests so tests don't sleep 25 real minutes!)*

### Cancellation Rules
- Allowed **only** when synced status is `PLACED` or `ACCEPTED` (before cooking begins).
- Once `PREPARING`, `OUT_FOR_DELIVERY`, or `DELIVERED`, `cancel_order` returns `ORDER_NOT_CANCELLABLE`.
- Already `CANCELLED` orders return `ORDER_NOT_CANCELLABLE` (idempotent informational message).
