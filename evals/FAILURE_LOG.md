# Evaluation Failure Log & Root-Cause Fixes (`evals/FAILURE_LOG.md`)

Every entry below documents a genuine failure or defect observed during Phase 5 evaluation runs (`pnpm eval:official`, `pnpm eval:mcp`, and `security_audit_phase5.test.ts`), the verified root cause, implemented fix, regression test, and observed before-vs-after behavior. Zero fabricated failures are included.

---

## FAIL-01: `compactResultForLlm` and `GenieWorkspace` Key Mismatch (`sample_safe_dishes` vs `matching_dishes`)
- **Intents / Scenarios Affected:** Official Intent #1 (`order something spicy under 300...`), Intent #2 (`light jain lunch`), Intent #9 (`jain food, gluten free`), and Genie Web Workspace `DishCard` rendering after `search_restaurants`.
- **Expected Behavior:** When `search_restaurants` returns compatible restaurants and sample safe dishes, both the LLM (`mcpClient.ts`) and the Web UI (`GenieWorkspace.tsx`) should receive real dishes with IDs, prices, spice levels, and ETAs.
- **Actual Behavior (Run 1):** `mcpClient.ts` checked `Array.isArray(r.matching_dishes)` while `apps/server/src/mcp/tools.ts` returned `sample_safe_dishes`. As a result, `compactResultForLlm` stripped all dishes into `matching_dishes: []`, starving the LLM of dish IDs and prices on Step 1. Likewise, `GenieWorkspace.tsx` failed to render `DishCard`s from `search_restaurants` payloads.
- **Root Cause:** Field-name drift between Phase 2 MCP schema (`sample_safe_dishes`, `eta_minutes`) and Phase 3/4 consumers (`matching_dishes`, `estimated_eta_minutes`).
- **Implemented Fix:** Updated `compactResultForLlm` in `apps/server/src/modules/agent/mcpClient.ts`, `sseClient.ts`, `apps/web/src/lib/types.ts`, `DishCard.tsx`, and `GenieWorkspace.tsx` to read `sample_safe_dishes ?? matching_dishes` and `eta_minutes ?? estimated_eta_minutes`.
- **Retest Result (Before vs After):**
  - *Before:* Intent #1 returned empty-dish apology (`search_restaurants` only, 0 cart items).
  - *After:* Intent #1 called `search_restaurants → add_to_cart(Mysore Masala Dosa ₹272, ETA 25m)` cleanly and awaited explicit confirmation (`matches_returned: 7`).

---

## FAIL-02: Literal Substring Search & Exact Cuisine Equality Caused False Zero-Match Results (Intents #2, #7, #9, #13)
- **Intents Affected:** Intent #2 (`Mumbai jain`, `"get me a light jain lunch"`), Intent #7 (`Bengaluru veg`, `"a vegetarian dinner without dairy under 350"`), Intent #9 (`Delhi jain + gluten`, `"jain food, gluten free"`), Intent #13 (`Bengaluru veg`, `"a dessert under 150"`).
- **Expected Behavior:** Dataset contains compatible dishes for every one of these requests (verified via DB queries and `prd/10_EVALUATION_STRATEGY.md`), so `search_restaurants` must return real matching dishes.
- **Actual Behavior:**
  - In Run 1, Intents #2 & #9 passed `"light jain lunch"` / `"jain food"` into `query`, matching 0 dish names literally and producing `"couldn't find any..."` apologies.
  - In Run 2 (after tightening assertions with `expect_matches_found`), Intent #7 (`{ cuisine: "Indian", query: "vegetarian dinner dairy-free" }`) and Intent #13 (`{ cuisine: "dessert", query: "dessert" }`) still returned `total: 0` because `catalog.service.ts` used `cuisine: { equals: input.cuisine }` (missing `"North Indian"`, `"South Indian"`, and `"Desserts"`), causing the smaller fallback model in Intent #7 to hallucinate `"Veggie Corner"`!
- **Root Cause:**
  1. `catalog.service.ts` executed literal `contains` even for non-food dietary/meal words (`"light jain lunch"`, `"vegetarian dinner"`).
  2. `catalog.service.ts` filtered `cuisine` with strict `equals` instead of `contains`, failing singular `"dessert"` vs `"Desserts"` and `"Indian"` vs `"North Indian"` / `"South Indian"`.
  3. System prompt (`prompt.ts`) lacked exact dataset cuisine labels and explicit instruction to omit `cuisine` when unsure.
- **Implemented Fix:** Added `normalizeCatalogQuery` in `apps/server/src/modules/restaurants/catalog.service.ts`, changed `cuisine` filter to `contains` (`mode: "insensitive"`), clarified `searchRestaurantsInputSchema.query.describe(...)` in `apps/server/src/mcp/schemas.ts`, and added all 8 exact dataset cuisines in `prompt.ts` (and fixed `"Beverages" → "Seafood"` in `apps/web/src/app/restaurants/page.tsx`).
- **Regression Test Added:** `apps/server/tests/security_audit_phase5.test.ts` → *"ignores non-food meal/diet filler queries (BUG-P5-05) while preserving specific dish searches"* (verifies `Mumbai light jain lunch > 0`, `Delhi jain food > 0`, `Bengaluru dessert > 0`, `Bengaluru Indian > 0`, `Bengaluru Spice House 7 === 0`).

---

## FAIL-03: System Prompt Delivery Fee Hallucination (`₹25` vs `₹0`)
- **Intents / Screens Affected:** Order previews in chat (`04_order_preview_desktop.png`, Official Intent responses).
- **Actual Behavior:** Phase 3 `prompt.ts` instructed Genie `"Delivery fee is ₹25 on top of subtotal"` while the commerce service (`DELIVERY_FEE_PAISE = 0`, `ADR-004`) billed `₹0`, causing contradictory assistant text like `"₹0 (delivery fee will be added on final checkout)"`.
- **Implemented Fix:** Updated `apps/server/src/modules/agent/prompt.ts` lines 93 & 95 to state `Delivery fee is ₹0 (Free Delivery).`
- **Before vs After:** Intent #1 & subsequent previews cleanly state `Delivery fee: ₹0 (Free Delivery)`.

---

## FAIL-04: Manual Cart Endpoints Could Bypass an Active Conversation Budget (`BUG-P5-02`)
- **Component:** `apps/server/src/modules/agent/orchestrator.ts` & `POST /api/cart/items`.
- **Root Cause:** Sending `"Show me options under ₹300"` updated `conversation.activeBudgetPaise` in PostgreSQL, but did **not** persist `Cart.activeBudgetPaise` until Genie itself called `add_to_cart`. A manual click on `POST /api/cart/items` (`₹343` dish `D0001`) could bypass the active conversation ceiling. Additionally, `"budget to ₹500"` was missed by `extractBudgetFromMessagePaise` (`budget(?:\s+of)?` missed `"to"`).
- **Implemented Fix:** Synced `Cart.activeBudgetPaise` via `prisma.cart.upsert` in `orchestrator.ts` (never overriding tighter stored profile defaults) and updated `extractBudgetFromMessagePaise` in `prompt.ts` to parse `"budget to / limit to / of / is / at"`.
- **Regression Test Added:** `apps/server/tests/security_audit_phase5.test.ts` → *"prevents manual REST cart endpoints from bypassing an active Genie conversation budget (BUG-P5-02)"*.

---

## FAIL-05: Groq Exhaustion Returned Raw `APICallError` (`INTERNAL_ERROR`) Instead of `429 RATE_LIMITED` + Unnecessary Clarifying Question in Intent #30
- **Observed Failures (Run 2):** Intents #8, #22, #28, #37, #40 hit exhausted Groq free-tier rate limits (`8,000` TPM / `200,000` TPD on `qwen/qwen3.8-27b`), returning `PROVIDER_ERROR:INTERNAL_ERROR` because `orchestrator.ts` threw the raw AI SDK error inside the `for` loop before reaching the post-loop check; and Intent #30 (`"jain food, gluten free"`, `openai/gpt-oss-20b`) asked what meal/cuisine was preferred instead of calling `search_restaurants` directly.
- **Implemented Fix:**
  1. Wrapped exhausted transient LLM errors inside `orchestrator.ts` (`!canFallback && isTransientLlmError(err)`) into explicit `AppError(ERROR_CODES.RATE_LIMITED, ..., 429)`.
  2. Updated `prompt.ts` Rule 4 to explicitly search immediately via `search_restaurants` whenever city and dietary profile already exist.
- **Honest Residual Note:** Groq's free tier (`100` RPD / `8,000` TPM / `200,000` TPD per model) limits sustained high-volume back-to-back 40-intent sweeps unless paced or paired with a Dev Tier / secondary provider (`GEMINI_API_KEY`).
