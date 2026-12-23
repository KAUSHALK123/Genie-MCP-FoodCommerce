# Next Session Handover — Starting Phase 2 (Remote MCP Server)

**Current Status:** Phase 1 (Commerce Backend) is **COMPLETE & VERIFIED**.  
**Next Phase:** **Phase 2 — Remote MCP Server (`/mcp`)** (Requires explicit user approval before starting!)

---

## Mandatory Boot Reading for Phase 2
1. `AGENTS.md`
2. `prd/02_FIXED_REQUIREMENTS.md` (`REQ-M3-01..10`)
3. `prd/07_MCP_CONTRACT.md`
4. `research/MCP_RESEARCH.md`
5. `tracking/PROGRESS.md`, `tracking/DECISIONS.md` (`ADR-002`, `ADR-003`)
6. `apps/server/src/services/commerce.ts`

---

## Phase 2 Reusable Commerce Services Ready for MCP
All 8 mandatory tools + 5 supporting tools can wrap `apps/server/src/services/commerce.ts` directly without duplicating guardrails or DB logic:

| MCP Tool Name | Target Service Function (`apps/server/src/services/commerce.ts`) | Auth Scope | Guardrails Enforced Inside Service |
|---|---|---|---|
| `search_restaurants` | `searchRestaurants(input, userId)` | `userId` from Bearer JWT | Filters closed restaurants by default, enforces diet/allergens/ETA |
| `get_menu` | `getMenu(input, userId)` | `userId` from Bearer JWT | Flags/filters diet, allergens, closed status |
| `add_to_cart` | `addToCart(userId, input)` | `userId` from Bearer JWT | Open restaurant, diet, normalized allergens, quantity, budget, single-restaurant |
| `view_cart` | `viewCart(userId)` | `userId` from Bearer JWT | Returns exact paise/rupee totals, ETA, validation issues |
| `preview_order` | `previewOrder(userId, input)` | `userId` from Bearer JWT | Revalidates all safety checks, mints cryptographic `confirmation_id`, flags `> ₹2,000` |
| `place_order` | `placeOrder(userId, input)` | `userId` from Bearer JWT | Atomic confirmation lock + revalidation + `> ₹2,000` check + order creation |
| `track_order` | `trackOrder(userId, orderId)` | `userId` from Bearer JWT | Ownership check + timestamp-driven lifecycle sync |
| `cancel_order` | `cancelOrder(userId, orderId, input)` | `userId` from Bearer JWT | Ownership check + lifecycle sync + `PLACED`/`ACCEPTED` only |
| `update_cart_item` | `updateCartItem(userId, dishId, input)` | `userId` from Bearer JWT | Revalidates diet, allergens, open restaurant, budget, bumps `cart.version` |
| `remove_from_cart` | `removeFromCart(userId, dishId)` | `userId` from Bearer JWT | Ownership check + bumps `cart.version` + invalidates confirmations |
| `clear_cart` | `clearCart(userId)` | `userId` from Bearer JWT | Clears cart + bumps `cart.version` + invalidates confirmations |
| `get_user_profile` | `getUserProfile(userId)` | `userId` from Bearer JWT | Returns diet, normalized allergens, default budget, addresses |
| `get_order_history` | `getOrderHistory(userId, limit)` | `userId` from Bearer JWT | Syncs active orders and returns user-scoped history |

### Authentication Reuse
- Mount `/mcp` on `apps/server` (`src/app.ts`) using `authenticateBearerToken(token)` from `apps/server/src/middleware/auth.ts` so tokens issued by both `POST /api/eval/token` and `POST /api/auth/login` work seamlessly on `/mcp`.
