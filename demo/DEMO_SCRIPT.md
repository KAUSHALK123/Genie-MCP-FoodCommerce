# Twiggy Genie — Hackathon Demo Video Script

**Target Duration:** ~4 minutes (concise, natural walkthrough showing real database, live SSE, MCP traces, guardrails, and bonus features)  
**Pre-Demo Checklist:**
1. Confirm services are running (`pnpm dev` locally or live deployed URLs).
2. Always use a **fresh isolated user** via **"Launch Fresh Demo Session"** on `/login` (defaults to `Bengaluru`, `veg`, allergen `["peanuts"]`, budget `₹500`) so the cart, order history, and budget start clean.
3. Verify at least 1 minute of Groq free-tier TPM headroom before recording.

---

## Exact Demo Walkthrough Sequence

### 1. Problem & Landing Page (~0:00–0:25)
- **Screen:** `/` (Landing Page)
- **Narration:** *"Food ordering apps fail when users have allergies, strict diets, or tight budgets—forcing manual filtering across dozens of menus. Meet **Twiggy Genie**: an AI food commerce platform where our Genie web app and external AI assistants like Cursor or Claude connect to the exact same authenticated Remote MCP server (`/mcp`) backed by deterministic PostgreSQL guardrails."*
- Click **Try Evaluator Demo** (or go to `/login` → click **Launch Fresh Demo Session**).

### 2. Genie Workspace, Context Banner & Voice Input (~0:25–0:55)
- **Screen:** `/chat` (Empty Conversation Welcome Screen)
- **Show:** Point out the `Veg`, `No peanut`, `Budget ₹500` badges, the **IST Meal-Slot & Live Open-Meteo Weather** banner, and the **EN / HI Voice Mic** button cleanly populating the editable composer without auto-submitting.
- **Prompt 1 (exact text):**
  > `Order something spicy under ₹300 that arrives within 30 minutes.`
- **Show during stream:** Point to real incremental streaming tokens and click **Inspect MCP trace** to show `search_restaurants` real JSON arguments, latency in ms, and compatible Dish Cards (`Medu Vada`, `Mysore Masala Dosa`, etc.).

### 3. Cart Addition & Multi-Turn Quantity Update (~0:55–1:30)
- **Prompt 2 (or click DishCard Add + ask Genie):**
  > `Add Mysore Masala Dosa to my cart.` *(Or pick the top returned safe spicy dish under ₹300.)*
- **Prompt 3 (Multi-turn memory):**
  > `Make it two.`
- **Show:** Watch Genie call `update_cart_item` via `/mcp`. If quantity × price (`e.g. ₹272 × 2 = ₹544`) exceeds the ₹300/₹500 budget, show **deterministic budget rejection** (`BUDGET_EXCEEDED`) in the tool trace! Then switch back cleanly:
  > `Okay, change quantity to one and preview my order.` *(Or `"Keep 1 dosa and show preview"`.)*

### 4. Dietary / Allergen Protection & Preview Guard (~1:30–2:00)
- **Action / Prompt 4:**
  > `Actually, add a peanut dish or chicken biryani too.`
- **Show:** Backend deterministically blocks peanut/non-veg dishes without altering cart state.
- **Show Order Preview Card:** Point out itemized rupees, delivery fee (`₹0`), ETA (`prep + Haversine travel`), `confirmation_id` countdown timer, and note that Genie **waits for explicit approval**—never calling `place_order` on its own.

### 5. Explicit Approval & Live SSE Order Tracking (~2:00–2:30)
- **Action:** Click **Confirm & Place Order** in `OrderPreviewCard`.
- **Show:** Order created (`ORD-...`) via atomic PostgreSQL transaction. Click into `/orders/[id]` to show the real-time SSE timeline (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) and explain timestamp-driven restart resilience.

### 6. External MCP Server, Evaluation Dashboard & Bonus Features (~2:30–3:35)
- **Screen:** `/mcp-docs`
  - Show `POST /api/eval/token`, `mcp.json` configuration, and click **Run Live tools/list Probe** + run `search_restaurants` in the **Interactive `/mcp` Playground** (`allowMutations` safeguard).
  - Scroll down to **Saved Evaluation & Security Benchmark** showing `32/40 (80%)` official intents, **`0` diet/allergen/budget/injection violations**, `13/13 MCP`, and filter pills (`All | Passed | Failed`).
- **Screen:** `/groups` (quick 20-second highlight)
  - Show `Group Order` room with shareable invite URL, isolated guest participant cookie support, individual vs shared allergen validation, and live SSE cart sync.
- **Bonus Highlight (Hinglish):** Mention Hinglish NLU (`"Bhai 300 ke andar veg dosa batao"`) + conditional rejection safety (`"Haan, lekin paneer change karo"` blocked).

### 7. Architecture & Closing (~3:35–4:00)
- Summarize **Genie = External MCP Client Parity**, integer paise math, deterministic backend enforcement, and public GitHub + live links.

---

## Backup Plan if Groq Free-Tier Rate Limits During Live Recording
1. If Groq returns `429 RATE_LIMITED` during live recording:
   - Do **not** fake a live response or hide the error.
   - Switch clearly to the **prerecorded local capture** *(explicitly label it on-screen and verbally as "Prerecorded local capture prior to Groq daily TPD exhaustion")*, OR demonstrate the deterministic REST + Interactive `/mcp-docs` Playground (`POST /api/mcp-execute`), Group Ordering SSE sync (`/groups`), and Playwright E2E video/screenshots (`docs/screenshots/01..10_*.png`).
2. Keep a 10-second gap between multi-step chat turns to stay comfortably under Groq's `8,000` TPM free-tier bucket.
