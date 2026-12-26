# 11 — UI/UX Architecture & Visual Identity (Approved & Implemented — Phase 4)

> [!NOTE]
> User explicitly approved the **Warm Kitchen Editorial** visual identity before Phase 4 implementation. All 13+ routes, liquid-glass surfaces, custom SVG branding, responsive mobile drawers, and Playwright E2E flows are implemented and verified in `apps/web`.

---

## 1. Approved Visual Identity (`Warm Kitchen Editorial`)

- **Palette:** Warm Ivory canvas (`#FAF7F2`), Elevated Cream (`#F3EDE3`), Rich Charcoal ink (`#1C1917`), Warm Muted Charcoal (`#57534E`), Saffron Orange primary accent (`#E85D04`), Fresh Herb Green safety/verified badge (`#15803D`), Crisp Crimson alert (`#B91C1C`), Warm Gold star/rating (`#D97706`).
- **Typography:** `Fraunces` (editorial serif headlines), `Plus Jakarta Sans` (high-legibility UI & menus), `JetBrains Mono` (MCP tool traces, confirmation tokens, prices, ETAs).
- **Branding (`BrandMark.tsx`):** Custom Twiggy flame-bowl + Genie spark monogram SVG mark + `"Twiggy"` / `"GENIE"` wordmark.
- **Photography (`cuisineMedia.ts`, `ADR-013`):** High-resolution local category photography (`apps/web/public/images/{hero-spread,cat-biryani,cat-south-indian,cat-dessert}.jpg`), clearly labeled as illustrative category photography rather than dish-specific photos.

---

## 2. Implemented Application Pages (`apps/web`)

| Route | Purpose | Key Capabilities |
|---|---|---|
| `/` | Landing page | Parallax editorial food photography, interactive sample prompt chips, how-Genie-works pillars, Quick Evaluator Demo Login |
| `/login` | Authentication | Email + password login + 1-click Quick Evaluator Demo Login (isolated user via `POST /api/eval/token`) |
| `/signup` | Registration | Email, password, name, city selector (6 cities), address, diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergens, default budget |
| `/onboarding` | Profile Wizard | Guided multi-step setup for diet, allergens, budget, city, and delivery address |
| `/chat` & `/chat/[id]` | **Genie Workspace (Primary App)** | 3-pane conversational cockpit: collapsible conversation rail, streaming SSE chat (`SafeMarkdown`, dish cards, expandable `ToolTracePanel`, `OrderPreviewCard`, 1-stage & `> ₹2,000` 2-stage confirmation), right `LiveCartPanel` |
| `/restaurants` | Restaurant Browser | Browse/filter 120 restaurants by city, cuisine, rating, open status, ETA, price, dietary & allergen toggles |
| `/restaurants/[id]` | Menu Detail | View restaurant menu with safety indicators (`SafeBadgeStrip`, declared allergens, spice level, ETA), add compatible dishes to cart |
| `/cart` | Dedicated Cart Page | Full cart review, quantity `+`/`-`/clear controls, budget indicator, checkout preview trigger |
| `/orders` | Order History | Past & active orders list with restaurant, total rupees, status badge, tracking links |
| `/orders/[id]` | Live Order Tracking | 5-step timeline (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), real-time `EventSource` SSE updates, cancel button when eligible |
| `/profile` | Preferences & Safety | Edit name, diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergens, default budget with immediate cart compatibility revalidation |
| `/addresses` | Saved Addresses | Add/edit/remove/default delivery addresses with city centroids & coordinates |
| `/mcp-docs` | Developer MCP Integration | Live `/api/mcp-discover` Streamable HTTP `initialize` + `tools/list` probe output, schema catalog, and copyable `mcp.json` snippet |

---

## 3. Genie Workspace Layout (`/chat` & `/chat/[id]`)

1. **Left Sidebar (Collapsible Rail / Mobile Drawer):**
   - "New Chat" button + persisted conversation history list (`GET /api/conversations`) with delete control
   - Active Safety Badge summary (`Bengaluru • veg • No peanut • Budget ₹500`)
   - Navigation shortcuts & quick cart access
2. **Center Column (Streaming AI Chat):**
   - Empty welcome screen with personalized greeting and runnable prompt chips
   - Streaming message thread with `SafeMarkdown` + inline interactive **Dish Cards**
   - Expandable **Tool-Call Trace Panel** (`ToolTracePanel.tsx`) showing live `tool_call`/`tool_result` durations, status badges (`success | error | blocked`), arguments, and sanitized outputs
   - **Order Preview Card** (`OrderPreviewCard.tsx`) with explicit **"Confirm & Place Order"** / **"Reject"** actions and dedicated second-stage high-value confirmation (`> ₹2,000`)
   - Inline Order Success card linking directly to `/orders/[id]`
3. **Right Panel (`LiveCartPanel` / Mobile Bottom Sheet):**
   - Synchronized in real time via `cart_sync` SSE events and REST fallback
   - Restaurant name, `+` / `-` / remove / clear controls, exact subtotal/total rupees, ETA estimate, and live budget progress bar
   - Explicit "Preview & Checkout" action

---

## 4. Accessibility, Security & Performance

- Responsive layouts verified across Desktop (`1440px`) and Mobile (`390px`) via Playwright (`docs/screenshots/01..07_*.png`).
- `HttpOnly` first-party cookie isolation via `/api/backend/[...path]` and `/api/demo-eval-login` (`ADR-012`).
- Declared allergen notices avoid false medical guarantees, distinguishing declared metadata compatibility from kitchen cross-contamination risk.
