# 07 — MCP Contract Specification

## 1. Beginner-Friendly Primer: How MCP Works in Twiggy Genie

- **What is MCP?** Model Context Protocol (MCP) is an open standard ("USB-C for AI tools") allowing any AI client (our Genie agent, MCP Inspector, Claude Desktop, or an automated judge) to discover and invoke server tools over a uniform JSON-RPC protocol.
- **Initialization & Discovery:**
  1. Client connects to `POST /mcp` with `Authorization: Bearer <token>` and sends `initialize`.
  2. Server authenticates the bearer token, validates protocol version, and returns server capabilities.
  3. Client sends `tools/list` → Server returns all tools with their exact names, descriptions, Zod-derived JSON `inputSchema`, and `outputSchema`.
  4. Client sends `tools/call` → Server executes the tool strictly under the bearer token's `userId` and returns `{ content: [{ type: "text", text: JSON }], structuredContent: <typed object>, isError?: boolean }`.
- **Streamable HTTP Transport (`/mcp`):** Uses a single `/mcp` endpoint supporting `POST` (JSON-RPC calls / SSE responses), `GET` (optional SSE stream), and `DELETE` (session close).

---

## 2. Authentication, Pagination, and Error Contract

- **Auth Requirement:** Every `/mcp` request requires `Authorization: Bearer <jwt>`. Missing/invalid token returns HTTP `401` (`UNAUTHENTICATED`). No tool ever accepts a `user_id` override parameter.
- **Pagination & Payload Hygiene:**
  - `search_restaurants` defaults to `limit = 10` (max `20`) and omits raw `dishes` to avoid blowing LLM token budgets.
  - `get_menu` defaults to `limit = 15` (max `25`) and automatically filters or flags safety compatibility while keeping descriptions compact.
- **Standard Error Envelope (`isError: true` + JSON in `content[0].text`):**
  *(Implementation note verified in Phase 2: `@modelcontextprotocol/sdk@1.32.3` `Client.callTool` validates `structuredContent` against `outputSchema` even when `isError: true`, so error results omit `structuredContent` and return the structured JSON error object in `content[0].text`.)*
  ```json
  {
    "ok": false,
    "error": {
      "code": "ALLERGEN_CONFLICT",
      "message": "Dish D0010 (Lemon Rice (Regular)) contains declared allergen: peanut.",
      "details": { "dish_id": "D0010", "conflicting_allergens": ["peanut"] }
    }
  }
  ```

### Canonical Error Codes
`UNAUTHENTICATED`, `FORBIDDEN`, `INVALID_INPUT`, `RESTAURANT_CLOSED`, `RESTAURANT_NOT_FOUND`, `DISH_NOT_FOUND`, `ALLERGEN_CONFLICT`, `DIET_VIOLATION`, `BUDGET_EXCEEDED`, `DIFFERENT_RESTAURANT_IN_CART`, `EMPTY_CART`, `CART_ITEM_NOT_FOUND`, `CONFIRMATION_REQUIRED`, `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_ALREADY_USED`, `CART_CHANGED`, `HIGH_VALUE_CONFIRMATION_REQUIRED`, `ORDER_NOT_FOUND`, `ORDER_NOT_CANCELLABLE`.

---

## 3. Mandatory MCP Tools (Exact 8 Names — Do Not Rename)

### Tool 1: `search_restaurants`
- **Purpose:** Search open/all restaurants in the user's city (or specified city) with optional dish-level matching, cuisine, diet, allergen-safe count, max price, min rating, max ETA, and spice filtering.
- **Input Schema:**
  - `city` (optional string; defaults to user's default address city)
  - `query` (optional string — matches restaurant name, cuisine, or matching dish names)
  - `cuisine` (optional string)
  - `max_price_rupees` (optional integer > 0)
  - `min_rating` (optional number `0..5`)
  - `max_eta_minutes` (optional integer > 1..180)
  - `min_spice_level` / `max_spice_level` (optional int `0..5`)
  - `include_closed` (optional boolean, default `false`)
  - `limit` (optional int `1..20`, default `10`), `offset` (optional int `>=0`, default `0`)
- **Output Schema:** `{ ok: true, city, total_matches, restaurants: [{ id, name, city, cuisine, description_untrusted, rating, is_open, open_hours, price_band, distance_km, estimated_eta_min, matching_safe_dishes_count, sample_safe_dishes: [{ id, name, price_rupees, spice_level, prep_minutes, eta_minutes, veg_type, jain_friendly }] }] }`
- **Guardrails:** Automatically applies the authenticated user's `diet` and `allergens` when counting/returning `sample_safe_dishes`. Wraps `description_untrusted` clearly; never executes text inside it.
- **Example Success:**
  - Req: `{ "query": "spicy", "max_price_rupees": 300, "max_eta_minutes": 30 }`
  - Res: `{ "ok": true, "city": "Bengaluru", "total_matches": 6, "restaurants": [{ "id": "R001", "name": "Chaat Hub 1", "is_open": true, "estimated_eta_min": 24, "matching_safe_dishes_count": 3, "sample_safe_dishes": [...] }] }`
- **Example Failure:** `INVALID_INPUT` if `max_price_rupees <= 0`.
- **Test Cases:** City isolation, `include_closed=false` excludes `R013`, ETA filtering respects distance+prep, allergen-unsafe dishes excluded from `sample_safe_dishes`.

### Tool 2: `get_menu`
- **Purpose:** Retrieve filtered menu dishes for a specific restaurant ID (`R001`..`R120`), enriched with calculated delivery ETA and safety compatibility flags.
- **Input Schema:**
  - `restaurant_id` (required string `R\d{3}`)
  - `query` (optional string)
  - `max_price_rupees` (optional integer > 0)
  - `min_spice_level` / `max_spice_level` (optional int `0..5`)
  - `include_unsafe` (optional boolean, default `false` — if `true`, marks unsafe dishes `is_safe_for_user: false` with `blocked_reasons` instead of hiding them, useful for explaining alternatives!)
  - `limit` (optional int `1..25`, default `25`), `offset` (optional int `>=0`, default `0`)
- **Output Schema:** `{ ok: true, restaurant: { id, name, city, cuisine, is_open, open_hours, rating, distance_km, travel_minutes }, dishes: [{ id, name, veg_type, jain_friendly, spice_level, allergens, price_rupees, prep_minutes, estimated_eta_minutes, rating, is_safe_for_user, blocked_reasons }] }`
- **Example Failure:** `RESTAURANT_NOT_FOUND` if `R999`.
- **Test Cases:** `get_menu("R001")` returns 25 dishes; user with `peanut` allergy sees `D0010` excluded (or flagged unsafe if `include_unsafe=true`); `R013` returns `is_open: false`.

### Tool 3: `add_to_cart`
- **Purpose:** Add a dish by `dish_id` and `quantity` to the authenticated user's cart after running **all deterministic safety checks**.
- **Input Schema:**
  - `dish_id` (required string `D\d{4}`)
  - `quantity` (optional integer `1..50`, default `1`)
  - `replace_cart_if_different_restaurant` (optional boolean, default `false`)
- **Output Schema:** `{ ok: true, cart: CartSummary }`
- **Guardrails:**
  1. Rejects closed restaurant (`RESTAURANT_CLOSED`).
  2. Rejects diet mismatch (`DIET_VIOLATION`, e.g., `veg` user adding `egg`/`nonveg`, or `jain` user adding `jain_friendly=false`).
  3. Rejects declared allergen overlap (`ALLERGEN_CONFLICT`).
  4. Rejects if adding exceeds user's active/default budget ceiling (`BUDGET_EXCEEDED`).
  5. Rejects different restaurant unless `replace_cart_if_different_restaurant=true` (`DIFFERENT_RESTAURANT_IN_CART`).
  6. Increments `cart.version` and invalidates prior confirmations.
- **Example Failure:** `ALLERGEN_CONFLICT` when `peanut`-allergic user calls `add_to_cart({ dish_id: "D0010", quantity: 1 })`.
- **Test Cases:** Allergen block, Jain block, closed restaurant `R013` dish block, budget block, cart version increment.

### Tool 4: `view_cart`
- **Purpose:** Return the authenticated user's current cart items, totals in rupees/paise, current restaurant info, estimated ETA, and budget status.
- **Input Schema:** `{}` (empty object — user derived from Bearer token).
- **Output Schema:** `{ ok: true, cart: { id, version, restaurant, items: [{ cart_item_id, dish_id, name, quantity, unit_price_rupees, line_total_rupees, spice_level, allergens, veg_type, jain_friendly }], subtotal_rupees, delivery_fee_rupees, total_rupees, estimated_eta_minutes, effective_budget_rupees, within_budget, item_count } }`
- **Test Cases:** Empty cart returns 0 items; populated cart reflects exact integer math and current ETA.

### Tool 5: `preview_order`
- **Purpose:** Revalidate the entire cart against safety, open-status, and budget rules, compute the final payable amount, and mint a single-use, time-limited **`confirmation_id`**.
- **Input Schema:**
  - `address_id` (optional UUID; defaults to user's default address)
  - `max_budget_rupees` (optional integer > 0; enforces explicit per-request ceiling if stricter than saved budget)
- **Output Schema:**
  - `{ ok: true, confirmation_id, expires_at, cart_version, requires_high_value_confirmation, high_value_threshold_rupees: 2000, summary: { restaurant_id, restaurant_name, delivery_address, items, subtotal_rupees, delivery_fee_rupees, total_rupees, estimated_eta_minutes }, safety_checks_passed: { restaurant_open: true, diet_ok: true, allergens_ok: true, budget_ok: true } }`
- **Guardrails:** Rejects `EMPTY_CART`, `RESTAURANT_CLOSED`, `ALLERGEN_CONFLICT`, `DIET_VIOLATION`, `BUDGET_EXCEEDED`. Sets `requires_high_value_confirmation = total_paise > 200000`.
- **Test Cases:** Mints unique `conf_...` token; sets `requires_high_value_confirmation: true` when total > ₹2,000; fails if cart is empty or budget exceeded.

### Tool 6: `place_order`
- **Purpose:** Atomically place an order using an unexpired, unconsumed `confirmation_id` generated by `preview_order`.
- **Input Schema:**
  - `confirmation_id` (required string)
  - `high_value_confirmed` (optional boolean, default `false` — **mandatory `true` when total > ₹2,000**)
- **Output Schema:** `{ ok: true, order: { order_id, status: "PLACED", restaurant_id, restaurant_name, total_rupees, estimated_eta_minutes, placed_at, items } }`
- **Guardrails:**
  - Rejects missing/unknown token (`CONFIRMATION_INVALID`).
  - Rejects expired token (`CONFIRMATION_EXPIRED`).
  - Rejects already used token (`CONFIRMATION_ALREADY_USED`).
  - Rejects another user's token (`CONFIRMATION_INVALID` / `FORBIDDEN`).
  - Rejects if cart mutated since preview (`CART_CHANGED`).
  - Rejects `> ₹2,000` if `high_value_confirmed !== true` (`HIGH_VALUE_CONFIRMATION_REQUIRED`).
  - Revalidates open restaurant, diet, allergens inside atomic PostgreSQL transaction.
  - Note on Genie Human Consent: When called via Genie Web/Agent chat, the agent orchestrator ALSO verifies `confirmation.humanApprovedAt !== null` (set by user explicit confirmation turn/button) before passing or allowing `place_order`. (See `09_SECURITY_GUARDRAILS.md` Section 5 for external MCP vs Genie consent separation.)

### Tool 7: `track_order`
- **Purpose:** Fetch the authenticated user's order status, running the timestamp-based lifecycle simulator first to persist any newly elapsed transitions (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
- **Input Schema:** `{ order_id: string }`
- **Output Schema:** `{ ok: true, order: { order_id, status, restaurant_name, total_rupees, estimated_eta_minutes, remaining_minutes, placed_at, timeline: [{ status, occurred_at, note }], cancellable } }`
- **Guardrails:** Rejects `ORDER_NOT_FOUND` (and returns `ORDER_NOT_FOUND` / `FORBIDDEN` if order belongs to another user—no cross-user existence leak).

### Tool 8: `cancel_order`
- **Purpose:** Cancel an authenticated user's order if it has not yet reached `PREPARING`.
- **Input Schema:** `{ order_id: string, reason?: string }`
- **Output Schema:** `{ ok: true, order_id, status: "CANCELLED", cancelled_at, refund_note }`
- **Guardrails:**
  - Syncs lifecycle timestamps first! If order has already transitioned to `PREPARING`, `OUT_FOR_DELIVERY`, or `DELIVERED`, rejects with `ORDER_NOT_CANCELLABLE`.
  - Rejects cross-user access.

---

## 4. Minimal Supporting MCP Tools (5 Proposed Additions)

| Tool Name | Justification | Input Schema |
|---|---|---|
| `update_cart_item` | Required for natural multi-turn edits like `"make it two"` without removing & re-adding | `{ dish_id: string, quantity: int (1..50) }` |
| `remove_from_cart` | Required for swaps like `"remove the dosa"` or `"swap the paneer"` | `{ dish_id: string }` |
| `clear_cart` | Clean reset when user changes mind across restaurants | `{}` |
| `get_user_profile` | Lets external MCP assistants inspect the user's diet, allergens, city, and budget upfront | `{}` |
| `get_order_history` | Lets user ask *"where is my last order?"* without remembering an order ID | `{ limit?: int (1..20) }` |

Every supporting tool enforces the same Bearer auth, Zod schemas, `structuredContent`, and deterministic guardrails.
