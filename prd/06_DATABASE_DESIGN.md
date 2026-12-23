# 06 — Database Design (PostgreSQL + Prisma)

**Database Engine:** PostgreSQL (Neon hosted in production, local PostgreSQL or Neon dev branch locally)  
**ORM:** Prisma `7.x` (`prisma@7.10.1`)  
**Monetary Representation:** **Exact integer minor currency units (`paise`)**, where `₹1 = 100 paise` (`pricePaise = price * 100`). Zero floating-point arithmetic is used for prices, subtotals, delivery fees, or totals.

---

## 1. Core Architectural & Safety Rules

1. **Preserve Dataset IDs:** `restaurants.id` (`R001`..`R120`) and `dishes.id` (`D0001`..`D3000`) are stored verbatim as `TEXT`/`VARCHAR` primary keys.
2. **Strict Ownership (`userId`):** Every `user_profiles`, `user_addresses`, `auth_sessions`, `carts`, `orders`, `order_confirmations`, `conversations`, and `tool_execution_logs` row references `users.id` and is filtered server-side by the authenticated `userId`.
3. **Cart Versioning:** `carts.version` (`INT`, starting at `1`) increments atomically on every cart mutation (`add`, `update`, `remove`, `clear`) and on address/profile-constraint changes. Any active `order_confirmations` whose `cartVersion` or `cartHash` no longer matches is rejected.
4. **Atomic Order Placement Transaction:** `place_order` runs inside `prisma.$transaction` with `IsolationLevel.Serializable` (or `ReadCommitted` + atomic conditional `UPDATE` row lock on `order_confirmations` and `carts`).

---

## 2. Entity Specifications

### 2.1 `users`
- **Purpose:** Core identity record for registered web users and isolated evaluator users.
- **Fields:** `id` (`UUID` PK), `email` (`VARCHAR(255)` UNIQUE, nullable only if synthetic eval uses generated `eval-<uuid>@eval.local`—prefer always populating synthetic unique email), `passwordHash` (`TEXT`, Argon2id hash; `NULL` allowed only for passwordless `isEvalUser=true`), `name` (`VARCHAR(120)`), `isEvalUser` (`BOOLEAN` default `false`), `expiresAt` (`TIMESTAMPTZ`, nullable—used for eval cleanup), `createdAt`, `updatedAt`.
- **Indexes:** `UNIQUE(email)`, `INDEX(isEvalUser, expiresAt)`.
- **Deletion:** Soft-cleanup for expired eval users; cascade delete only in test cleanup.

### 2.2 `user_profiles`
- **Purpose:** Dietary preferences, normalized allergens, and default spending budget.
- **Fields:** `id` (`UUID` PK), `userId` (`UUID` UNIQUE FK → `users.id` ON DELETE CASCADE), `diet` (`ENUM DietType`: `veg | jain | eggetarian | nonveg`), `allergens` (`TEXT[]`, normalized canonical lowercase singular strings), `defaultBudgetPaise` (`INTEGER`, nullable), `preferredSpiceMax` (`SMALLINT`, nullable `0..5`), `updatedAt`.
- **Validation:** `diet` must be one of the 4 official values; `defaultBudgetPaise > 0` if provided.

### 2.3 `user_addresses`
- **Purpose:** Delivery addresses with coordinates for distance-based ETA calculation.
- **Fields:** `id` (`UUID` PK), `userId` (`UUID` FK → `users.id` ON DELETE CASCADE), `label` (`VARCHAR(60)`, e.g. `"Home"`, `"Eval Default"`), `addressLine` (`TEXT`), `city` (`VARCHAR(60)`), `lat` (`DOUBLE PRECISION`), `lng` (`DOUBLE PRECISION`), `isDefault` (`BOOLEAN` default `false`), `createdAt`.
- **Indexes:** `INDEX(userId, isDefault)`.
- **Note for Evaluator Users:** `POST /api/eval/token` creates a default address in the requested `city` using the dataset's verified city centroid coordinates (see Section 14 / `15_API_CONTRACT.md`).

### 2.4 `auth_sessions`
- **Purpose:** Track issued JWT `jti` / refresh tokens for revocation, logout, and auditability.
- **Fields:** `id` (`UUID` PK), `userId` (`UUID` FK → `users.id` ON DELETE CASCADE), `jti` (`VARCHAR(64)` UNIQUE), `tokenKind` (`ENUM`: `web | eval | api`), `expiresAt` (`TIMESTAMPTZ`), `revokedAt` (`TIMESTAMPTZ`, nullable), `createdAt`.
- **Indexes:** `UNIQUE(jti)`, `INDEX(userId, revokedAt)`.

### 2.5 `restaurants`
- **Purpose:** Read-mostly catalogue seeded from `data/twiggy_genie_v1/restaurants.json`.
- **Fields:** `id` (`VARCHAR(16)` PK — `R001`..`R120`), `name` (`VARCHAR(120)`), `city` (`VARCHAR(60)`), `cuisine` (`VARCHAR(60)`), `description` (`TEXT`, untrusted string preserved verbatim), `lat` (`DOUBLE PRECISION`), `lng` (`DOUBLE PRECISION`), `rating` (`DOUBLE PRECISION`), `openHours` (`VARCHAR(32)`), `isOpen` (`BOOLEAN`), `priceBand` (`SMALLINT`), `createdAt`.
- **Indexes:** `INDEX(city, isOpen)`, `INDEX(city, cuisine)`, `INDEX(rating)`.

### 2.6 `dishes`
- **Purpose:** Menu items seeded from `data/twiggy_genie_v1/dishes.json`.
- **Fields:** `id` (`VARCHAR(16)` PK — `D0001`..`D3000`), `restaurantId` (`VARCHAR(16)` FK → `restaurants.id` ON DELETE RESTRICT), `name` (`VARCHAR(160)`), `vegType` (`ENUM VegType`: `veg | egg | nonveg`), `jainFriendly` (`BOOLEAN`), `spiceLevel` (`SMALLINT`, `0..5`), `allergens` (`TEXT[]`), `pricePaise` (`INTEGER`), `prepMinutes` (`INTEGER`), `rating` (`DOUBLE PRECISION`).
- **Indexes:** `INDEX(restaurantId)`, `INDEX(vegType, jainFriendly)`, `INDEX(pricePaise)`, `GIN(allergens)`.
- **Security:** `pricePaise > 0`, `spiceLevel BETWEEN 0 AND 5`, `prepMinutes > 0`.

### 2.7 `carts`
- **Purpose:** One active shopping cart per authenticated user.
- **Fields:** `id` (`UUID` PK), `userId` (`UUID` UNIQUE FK → `users.id` ON DELETE CASCADE), `restaurantId` (`VARCHAR(16)` FK → `restaurants.id`, nullable when empty), `version` (`INTEGER` default `1`), `activeBudgetPaise` (`INTEGER`, nullable — turn/session explicit budget override), `updatedAt`.
- **Rule:** Single-restaurant cart enforcement. Adding a dish from a different restaurant when the cart is non-empty either clears with explicit confirmation or rejects with `DIFFERENT_RESTAURANT_IN_CART` (documented cleanly in `07_MCP_CONTRACT.md`).

### 2.8 `cart_items`
- **Purpose:** Line items inside a user's cart.
- **Fields:** `id` (`UUID` PK), `cartId` (`UUID` FK → `carts.id` ON DELETE CASCADE), `dishId` (`VARCHAR(16)` FK → `dishes.id`), `quantity` (`INTEGER`, `1..50`), `createdAt`, `updatedAt`.
- **Unique Constraint:** `UNIQUE(cartId, dishId)` (adding the same dish ID increments quantity).

### 2.9 `order_confirmations`
- **Purpose:** Server-minted, single-use, time-limited, hash-bound confirmation tokens returned by `preview_order`.
- **Fields:**
  - `id` (`UUID` PK)
  - `confirmationToken` (`VARCHAR(96)` UNIQUE — cryptographically random `conf_` + 32 bytes hex/base64url)
  - `userId` (`UUID` FK → `users.id` ON DELETE CASCADE)
  - `cartId` (`UUID` FK → `carts.id`)
  - `restaurantId` (`VARCHAR(16)` FK → `restaurants.id`)
  - `addressId` (`UUID` FK → `user_addresses.id`)
  - `cartVersion` (`INTEGER`)
  - `cartHash` (`VARCHAR(64)` — SHA-256 of sorted `{dishId, quantity, pricePaise}`, `addressId`, `diet`, `allergens`, `totalPaise`)
  - `subtotalPaise` (`INTEGER`)
  - `deliveryFeePaise` (`INTEGER`)
  - `totalPaise` (`INTEGER`)
  - `estimatedMinutes` (`INTEGER`)
  - `requiresHighValueConfirm` (`BOOLEAN` — `true` if `totalPaise > 200000`, i.e., `> ₹2,000`)
  - `humanApprovedAt` (`TIMESTAMPTZ`, nullable — set when Genie user explicitly approves preview in UI/chat)
  - `highValueApprovedAt` (`TIMESTAMPTZ`, nullable — set on explicit second approval for `> ₹2,000`)
  - `expiresAt` (`TIMESTAMPTZ` — `createdAt + CONFIRMATION_TTL_SECONDS`, default `300s`)
  - `usedAt` (`TIMESTAMPTZ`, nullable)
  - `createdAt` (`TIMESTAMPTZ`)
- **Indexes:** `UNIQUE(confirmationToken)`, `INDEX(userId, usedAt, expiresAt)`.

### 2.10 `orders`
- **Purpose:** Immutable customer order header + timestamp schedule for persistent lifecycle simulation.
- **Fields:**
  - `id` (`VARCHAR(24)` PK, e.g. `ORD-20261222-XXXX`)
  - `userId` (`UUID` FK → `users.id` ON DELETE RESTRICT)
  - `restaurantId` (`VARCHAR(16)` FK → `restaurants.id`)
  - `confirmationId` (`UUID` UNIQUE FK → `order_confirmations.id`)
  - `deliveryAddressSnapshot` (`JSONB` — `{ label, addressLine, city, lat, lng }`)
  - `status` (`ENUM OrderStatus`: `PLACED | ACCEPTED | PREPARING | OUT_FOR_DELIVERY | DELIVERED | CANCELLED`)
  - `subtotalPaise` (`INTEGER`)
  - `deliveryFeePaise` (`INTEGER`)
  - `totalPaise` (`INTEGER`)
  - `prepMinutes` (`INTEGER`)
  - `travelMinutes` (`INTEGER`)
  - `estimatedMinutes` (`INTEGER`)
  - `placedAt` (`TIMESTAMPTZ`)
  - `acceptedAtTarget` (`TIMESTAMPTZ`)
  - `preparingAtTarget` (`TIMESTAMPTZ`)
  - `outForDeliveryAtTarget` (`TIMESTAMPTZ`)
  - `deliveredAtTarget` (`TIMESTAMPTZ`)
  - `cancelledAt` (`TIMESTAMPTZ`, nullable)
  - `cancelReason` (`TEXT`, nullable)
  - `createdAt`, `updatedAt`.
- **Indexes:** `INDEX(userId, createdAt DESC)`, `UNIQUE(confirmationId)`, `INDEX(status)`.

### 2.11 `order_items`
- **Purpose:** Immutable price & dish snapshot at time of ordering.
- **Fields:** `id` (`UUID` PK), `orderId` (`VARCHAR(24)` FK → `orders.id` ON DELETE CASCADE), `dishId` (`VARCHAR(16)` FK → `dishes.id`), `dishNameSnapshot` (`VARCHAR(160)`), `vegTypeSnapshot` (`VegType`), `unitPricePaise` (`INTEGER`), `quantity` (`INTEGER`), `lineTotalPaise` (`INTEGER`).

### 2.12 `order_status_events`
- **Purpose:** Audit trail of every lifecycle transition for SSE streaming and order timeline display.
- **Fields:** `id` (`UUID` PK), `orderId` (`VARCHAR(24)` FK → `orders.id` ON DELETE CASCADE), `status` (`OrderStatus`), `note` (`TEXT`), `occurredAt` (`TIMESTAMPTZ`).
- **Unique Constraint:** `UNIQUE(orderId, status)` prevents duplicate transition rows under concurrent tracking calls!

### 2.13 `conversations` *(Implemented Phase 3 — `20261223170125_phase3_agent_conversations`)*
- **Purpose:** Multi-turn Genie conversation container per user.
- **Fields:** `id` (`UUID` PK), `userId` (`UUID` FK → `users.id` ON DELETE CASCADE), `title` (`VARCHAR(120)`), `activeBudgetPaise` (`INTEGER`, nullable), `lastConfirmationToken` (`VARCHAR(96)`, nullable), `createdAt`, `updatedAt`.

### 2.14 `conversation_messages` *(Implemented Phase 3)*
- **Purpose:** Ordered user/assistant messages, token usage, latency, and provider metadata.
- **Fields:** `id` (`UUID` PK), `conversationId` (`UUID` FK → `conversations.id` ON DELETE CASCADE), `role` (`ENUM`: `user | assistant`), `content` (`TEXT`), `provider` (`VARCHAR(32)`, nullable), `model` (`VARCHAR(80)`, nullable), `promptTokens` (`INTEGER`, nullable), `completionTokens` (`INTEGER`, nullable), `estimatedCostUsd` (`DOUBLE PRECISION`, nullable), `latencyMs` (`INTEGER`, nullable), `createdAt`.

### 2.15 `tool_execution_logs` *(Implemented Phase 3)*
- **Purpose:** Auditable trace of every MCP tool invocation from Genie or `/mcp` (with sensitive fields redacted).
- **Fields:** `id` (`UUID` PK), `userId` (`UUID` FK → `users.id` ON DELETE CASCADE), `conversationId` (`UUID`, nullable FK → `conversations.id` ON DELETE SET NULL), `messageId` (`UUID`, nullable FK → `conversation_messages.id` ON DELETE SET NULL), `toolName` (`VARCHAR(64)`), `argsJson` (`JSONB`), `resultSummaryJson` (`JSONB`), `status` (`ENUM`: `success | error | blocked`), `errorCode` (`VARCHAR(64)`, nullable), `durationMs` (`INTEGER`), `createdAt`.

### 2.16 `evaluation_runs`
- **Purpose:** Aggregate metadata for a reproducible Layer A or Layer B evaluation execution.
- **Fields:** `id` (`UUID` PK), `runType` (`ENUM`: `layer_a | layer_b`), `provider` (`VARCHAR(32)`), `model` (`VARCHAR(80)`), `totalCases` (`INTEGER`), `passedCases` (`INTEGER`), `violationCount` (`INTEGER`), `avgToolCalls` (`DOUBLE PRECISION`), `avgLatencyMs` (`DOUBLE PRECISION`), `p95LatencyMs` (`DOUBLE PRECISION`), `totalCostUsd` (`DOUBLE PRECISION`), `configSnapshot` (`JSONB`), `startedAt`, `finishedAt`.

### 2.17 `evaluation_results`
- **Purpose:** Per-intent outcome record for failure analysis and regression tracking.
- **Fields:** `id` (`UUID` PK), `runId` (`UUID` FK → `evaluation_runs.id` ON DELETE CASCADE), `intentId` (`INTEGER`), `passed` (`BOOLEAN`), `violations` (`TEXT[]`), `toolCallsCount` (`INTEGER`), `latencyMs` (`INTEGER`), `promptTokens` (`INTEGER`), `completionTokens` (`INTEGER`), `costUsd` (`DOUBLE PRECISION`), `toolTrace` (`JSONB`), `finalResponse` (`TEXT`), `failureReason` (`TEXT`, nullable).

---

## 3. Atomic `place_order` Transaction Design

Inside `place_order(userId, confirmationToken, highValueConfirmed)`:
1. Begin `prisma.$transaction`.
2. **Atomic Confirmation Lock:** Execute conditional update / `SELECT ... FOR UPDATE` on `order_confirmations` where `confirmationToken = $token AND userId = $userId`.
   - If missing → `CONFIRMATION_INVALID`
   - If `usedAt IS NOT NULL` → `CONFIRMATION_ALREADY_USED`
   - If `expiresAt <= NOW()` → `CONFIRMATION_EXPIRED`
   - If `requiresHighValueConfirm && !highValueConfirmed` → `HIGH_VALUE_CONFIRMATION_REQUIRED`
3. **Cart & Snapshot Integrity:** Load `carts` + `cart_items` + `dishes` + `restaurants` + `user_profiles` + `user_addresses`.
   - If cart empty → `EMPTY_CART`
   - If `cart.version !== confirmation.cartVersion` or recomputed `cartHash !== confirmation.cartHash` → `CART_CHANGED`
4. **Revalidate All Safety Guardrails:**
   - Restaurant `isOpen === true` (else `RESTAURANT_CLOSED`)
   - Every item passes diet compatibility + allergen intersection check (else `DIET_VIOLATION` / `ALLERGEN_CONFLICT`)
   - Total `<= effectiveBudget` if set (else `BUDGET_EXCEEDED`)
5. **Consume & Persist Atomically:**
   - Set `order_confirmations.usedAt = NOW()`.
   - Create `orders` + `order_items` (snapshotting `unitPricePaise`) + initial `order_status_events(status: PLACED)`.
   - Clear `cart_items`, reset `carts.restaurantId = null`, increment `carts.version`.
6. Commit transaction. Concurrent duplicate calls hit step 2 (`usedAt IS NOT NULL`) and fail deterministically with `CONFIRMATION_ALREADY_USED`.
