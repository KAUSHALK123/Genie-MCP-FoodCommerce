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

### Health
- `GET /health` → `{ status: "ok", db: "connected", timestamp }`

### Authentication (`/api/auth`)
- `POST /api/auth/signup` → `{ email, password, name, city, addressLine, lat?, lng?, diet, allergens?, defaultBudgetRupees? }` → Sets `HttpOnly` cookie + returns `{ user, profile, addresses }`.
- `POST /api/auth/login` → `{ email, password }` → Verifies Argon2id hash, sets `HttpOnly` cookie + returns `{ user, profile }`.
- `POST /api/auth/logout` → Revokes `auth_sessions.jti` and clears cookie.
- `GET /api/auth/me` → Returns current authenticated user, profile, and addresses (`401` if unauthenticated).

### Profile & Addresses (`/api/profile`)
- `PATCH /api/profile` → Update `diet`, `allergens`, `defaultBudgetRupees`, `preferredSpiceMax`. (Invalidates active `OrderConfirmation` if safety constraints tighten!)
- `POST /api/profile/addresses` → Add delivery address.
- `PATCH /api/profile/addresses/:id/default` → Switch active default delivery address (invalidates active confirmation).

### Restaurants & Menus (`/api/restaurants`)
- `GET /api/restaurants` → Query params: `city, query, cuisine, minRating, maxPrice, maxEta, includeClosed, limit, offset`. Enriched with ETA & safe dish count if authenticated.
- `GET /api/restaurants/:id` → Restaurant details + dishes (annotated with `isSafeForUser`, `blockedReasons`, `estimatedEtaMinutes`).

### Cart (`/api/cart`)
- `GET /api/cart`
- `POST /api/cart/items` (`{ dishId, quantity, replaceCartIfDifferentRestaurant? }`)
- `PATCH /api/cart/items/:dishId` (`{ quantity }`)
- `DELETE /api/cart/items/:dishId`
- `DELETE /api/cart`

### Orders & Checkout (`/api/orders`)
- `POST /api/orders/preview` (`{ addressId?, maxBudgetRupees? }`) → Returns preview + `confirmationId`.
- `POST /api/orders/confirm-intent` (`{ confirmationToken, highValueConfirmed? }`) → Explicit UI button endpoint recording `humanApprovedAt` / `highValueApprovedAt` on `OrderConfirmation`.
- `POST /api/orders` (`{ confirmationToken, highValueConfirmed? }`) → Places order atomically.
- `GET /api/orders` → User's order history.
- `GET /api/orders/:id` → Syncs timestamp-driven simulator & returns order + timeline.
- `GET /api/orders/:id/stream` → **SSE (`text/event-stream`)** pushing live status updates until `DELIVERED` or `CANCELLED`.
- `POST /api/orders/:id/cancel` (`{ reason? }`) → Cancels if `PLACED` or `ACCEPTED`.

### Genie Chat (`/api/chat`)
- `GET /api/conversations` → List user conversations.
- `GET /api/conversations/:id/messages` → Messages + persisted `tool_execution_logs`.
- `POST /api/chat` → `{ conversationId?, message, confirmToken?, highValueConfirmed? }` → Streams assistant text + tool traces + `cart_sync` + `preview_ready` via SSE.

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
