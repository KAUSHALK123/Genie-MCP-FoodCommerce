# 11 — UI/UX Architecture Plan (Pending Visual Design Approval)

> [!IMPORTANT]
> Per Phase 0 rules, **final color palette, typography, brand logo/mark, 3D/motion style, and visual identity are NOT finalized here** and require explicit user approval before Phase 4 implementation. This document defines functional layout, routes, and component architecture only.

---

## 1. Proposed Application Pages (`apps/web`)

| Route | Purpose | Key Capabilities |
|---|---|---|
| `/` | Landing page | Clear value proposition, sample NL prompt preview, CTA to Sign Up / Try Genie |
| `/signup` | Registration | Email, password, name, city, delivery address, diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergens, default budget |
| `/login` | Authentication | Email + password login with inline validation and error states |
| `/chat` | **Genie Workspace (Primary App)** | 3-pane conversational ordering cockpit (sidebar + chat + live cart) |
| `/restaurants` | Restaurant Browser | Browse/filter 120 restaurants by city, cuisine, rating, open status, ETA |
| `/restaurants/[id]` | Menu Detail | View 25 dishes with safety badges (`Allergen Safe`, `Jain`, `Spice`), add to cart directly |
| `/profile` | Preferences & Addresses | Edit diet, allergens, default budget, manage saved delivery coordinates |
| `/orders` | Order History | Past & active orders with total, items, status badge |
| `/orders/[id]` | Live Order Tracking | Stepper (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), real-time SSE updates, cancel button when eligible |
| `/playground` *(P3 Optional)* | MCP Developer Playground | Inspect `/mcp` tools and test live tool payloads with token (only if P0–P1 complete) |

---

## 2. Genie Workspace Layout (`/chat`)

1. **Left Sidebar (Collapsible on Mobile):**
   - "New Chat" button
   - Conversation history list (persisted in PostgreSQL)
   - Quick navigation links (`Restaurants`, `Orders`, `Profile`)
   - Active Safety Badge summary (e.g., `Bengaluru • Veg • No Peanut • Budget ₹500`)
2. **Center Column (Streaming AI Chat):**
   - Message stream with markdown formatting
   - Inline interactive **Restaurant & Dish Cards** (price, spice dots, prep/ETA, safety badges, "Add" quick action)
   - Expandable **Tool-Call Trace Panel** per assistant turn (tool name, duration, status badge, collapsible JSON arguments/result)
   - Focused **Clarification Quick-Chips** when Genie asks a single clarifying question
   - **Order Preview Card** inside chat with explicit **"Confirm Order"** button (and secondary modal/confirmation step when total > ₹2,000)
   - **Inline Live Order Status Card** when an order is placed
3. **Right Panel (Live Cart & Safety Rail — Drawer on Mobile):**
   - Synchronized in real time via `cart_sync` stream events and REST fallback
   - Restaurant name & open status indicator
   - Line items with `+` / `-` / remove controls
   - Subtotal, ETA estimate, effective budget bar
   - Dietary & allergen safety verification status indicator
   - Explicit Checkout / Preview trigger

---

## 3. Accessibility, Responsiveness & Performance Rules

- Mobile-first responsive breakpoints (drawer navigation + bottom-sheet cart on `< 768px`).
- Keyboard navigation and ARIA labels on confirmation buttons, allergen alerts, and order steppers.
- Animations (Framer Motion) strictly limited to purposeful layout transitions (`prefers-reduced-motion` respected) and never blocking input responsiveness.
