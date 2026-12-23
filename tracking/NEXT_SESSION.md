# Next Session Handover — Starting Phase 4 (Next.js Web Frontend)

**Current Status:** Phase 3 (Groq-Powered Genie AI Agent + `/api/chat` + `/api/conversations/*`) is **COMPLETE & VERIFIED**.  
**Next Phase:** **Phase 4 — Frontend and User Experience (`apps/web`)**  
**MANDATORY PREREQUISITE (`AGENTS.md` & `prd/12`):** Ask the user for explicit approval of the visual identity (color palette, typography, branding, motion) **before finalizing or building the visual theme**, and obtain explicit approval before starting Phase 4!

---

## Mandatory Boot Reading for Phase 4
1. `AGENTS.md`
2. `prd/02_FIXED_REQUIREMENTS.md` (`REQ-M4-09`, `REQ-M1`, `REQ-M2`)
3. `prd/11_UI_UX_PLAN.md`
4. `prd/15_API_CONTRACT.md`
5. `tracking/PROGRESS.md`, `tracking/DECISIONS.md`, `tracking/KNOWN_ISSUES.md`
6. `apps/server/src/modules/agent/{chat.routes.ts,types.ts,orchestrator.ts}`

---

## Phase 4 Frontend ↔ Backend Integration Contract (Verified Implemented)

All browser requests use `credentials: "include"` (for `HttpOnly` `twiggy_session` cookie set by `/api/auth/signup` and `/api/auth/login`) **or** `Authorization: Bearer <token>` (e.g., for eval/demo token mode). Backend CORS allows `WEB_APP_URL` (`http://localhost:3000`).

### 1. Authentication & Profile Endpoints
- `POST /api/auth/signup` → `{ email, password, name, city, addressLine?, diet?, allergens?, defaultBudgetRupees? }`
- `POST /api/auth/login` → `{ email, password }`
- `POST /api/auth/logout` → revokes session & clears cookie
- `GET /api/auth/me` → current user + profile + addresses (`401` when logged out)
- `GET /api/profile` / `PATCH /api/profile` → returns `cartValidation` if profile diet/allergens invalidate active cart
- `GET|POST /api/addresses`, `PATCH|DELETE /api/addresses/:id`
- `POST /api/eval/token` → instant guest/evaluator session `{ diet, allergens, city, budget? }` → `{ token }`

### 2. Catalog, Cart & Orders Endpoints
- `GET /api/restaurants`, `GET /api/restaurants/:id/menu`, `GET /api/dishes/search`
- `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:itemId`, `DELETE /api/cart/items/:itemId`, `DELETE /api/cart`
- `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:orderId/status`, `POST /api/orders/:orderId/cancel`
- `GET /api/orders/:orderId/stream` → **SSE (`text/event-stream`)** pushing live lifecycle status updates until terminal `DELIVERED` or `CANCELLED`.

### 3. Genie Conversations & Streaming Chat (`/api/chat` & `/api/conversations`)
- `GET /api/conversations` → `{ conversations: [{ id, title, activeBudgetRupees, lastConfirmationToken, messageCount, createdAt, updatedAt }] }`
- `POST /api/conversations` → `{ title? }` → `201 { conversation }`
- `GET /api/conversations/:id` (or `/:id/messages`) → `{ conversation, messages: [{ id, role, content, provider, model, promptTokens, completionTokens, estimatedCostUsd, latencyMs, createdAt, toolTraces }] }`
- `DELETE /api/conversations/:id` → `{ deleted: true, id }`
- `POST /api/conversations/:id/approve` (`{ confirmation_id?, high_value_confirmed? }`):
  - Normal order (`≤ ₹2,000`): returns `201 { status: "placed", order, toolTraces }`.
  - High-value order (`> ₹2,000`): first call returns `200 { status: "awaiting_high_value_confirmation", confirmation_id, requires_high_value_confirmation: true, total_rupees, message }`; render explicit second-stage confirmation modal and resend with `{ confirmation_id, high_value_confirmed: true }` to receive `201 { status: "placed", order }`.
- `POST /api/conversations/:id/reject` (`{ confirmation_id?, reason? }`) → `200 { status: "rejected", confirmation_id }` (invalidates confirmation, preserves cart).
- `POST /api/chat` (`{ conversationId?, message, confirmToken?, highValueConfirmed? }`):
  - **Response:** `Content-Type: text/event-stream` emitting `event: <type>\ndata: <json>\n\n`:
    - `conversation`: `{ type, conversationId, title }`
    - `text_delta`: `{ type, delta }`
    - `tool_call`: `{ type, toolCallId, toolName, args }`
    - `tool_result`: `{ type, toolCallId, toolName, status: "success" | "error" | "blocked", errorCode, durationMs, result }`
    - `recommendations`: `{ type, sourceTool: "search_restaurants" | "get_menu", restaurants?, restaurant?, dishes? }` → render clickable restaurant & dish cards!
    - `cart_sync`: `{ type, cart }` → sync right-side Live Cart Panel immediately!
    - `preview_ready`: `{ type, preview: { confirmation_id, expires_at, requires_high_value_confirmation, summary, safety_checks_passed } }` → render inline Order Preview Card with Approve / Reject controls!
    - `order_placed`: `{ type, order: { order_id, status, restaurant_name, total_rupees, estimated_eta_minutes, items } }` → render Order Confirmation Card + link to `/orders/[id]`!
    - `done`: `{ type, conversationId, messageId, provider, model, promptTokens, completionTokens, estimatedCostUsd, latencyMs, toolTraces }`
    - `error`: `{ type, code, message }`

### 4. Developer CLI Utility (Available Immediately)
Run `pnpm dev:server` in one terminal and `pnpm --filter @twiggy/server chat:cli` in another to test `/api/chat`, `/approve`, and `/reject` interactively before `apps/web` is built.
