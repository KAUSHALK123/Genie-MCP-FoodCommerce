# 03 — Feature Inventory

Status legend: `NOT STARTED` | `IN PROGRESS` | `IMPLEMENTED` | `VERIFIED` | `BLOCKED` | `DEFERRED`

---

## 1. P0 — Mandatory Core Features

| Feature ID | Feature Name | Req Mapping | Phase | Dependencies | Acceptance Criteria Summary | Status |
|---|---|---|---|---|---|---|
| `FEAT-001` | Monorepo & Postgres/Prisma Setup | Foundation | Phase 1 | Node 22, pnpm, Neon DB | Workspaces compile; Prisma schema migrates cleanly | `VERIFIED` |
| `FEAT-002` | Dataset Seeder (120R / 3000D) | `REQ-M2-01..02` | Phase 1 | `FEAT-001`, `data/` | Idempotent seed preserves `R001..R120`, `D0001..D3000` | `VERIFIED` |
| `FEAT-003` | Auth (Signup, Login, Argon2id, JWT) | `REQ-M1-01..04` | Phase 1 | `FEAT-001` | Argon2id hashes; bearer JWT & secure cookie auth work | `VERIFIED` |
| `FEAT-004` | User Profile & Addresses | `REQ-M1-05..09` | Phase 1 | `FEAT-003` | Diet, allergens, budget, city/coords saved & isolated | `VERIFIED` |
| `FEAT-005` | Public Evaluator Token Endpoint | `REQ-M6-01..02` | Phase 1 | `FEAT-003..004` | `POST /api/eval/token` creates fresh user & returns valid `/mcp` token | `VERIFIED` |
| `FEAT-006` | Restaurant & Menu Search + Filters | `REQ-M2-01..07` | Phase 1 | `FEAT-002` | Filters by city, cuisine, diet, allergen, price, rating, ETA | `VERIFIED` |
| `FEAT-007` | Haversine + Prep ETA Engine | `REQ-M2-08..09` | Phase 1 | `FEAT-002`, `FEAT-004` | `ETA = max(prep_minutes) + travel_minutes`; handles missing coords | `VERIFIED` |
| `FEAT-008` | Cart CRUD & Versioning | `REQ-M2-10..11` | Phase 1 | `FEAT-004`, `FEAT-006` | Add/update/remove/clear; increments `cart.version`; enforces single restaurant | `VERIFIED` |
| `FEAT-009` | Deterministic Safety Guardrails | `REQ-M5-01..10` | Phase 1 | `FEAT-004`, `FEAT-008` | Blocks allergens, diet violations, closed restaurants, budget overruns | `VERIFIED` |
| `FEAT-010` | Order Preview & Confirmation IDs | `REQ-M3-08..09` | Phase 1 | `FEAT-008`, `FEAT-009` | Cryptographic token bound to user, cart hash, total, TTL, `> ₹2,000` flag | `VERIFIED` |
| `FEAT-011` | Atomic Order Placement & Cancellation | `REQ-M2-12,14` | Phase 1 | `FEAT-010` | Serializable/locked TX prevents replay & race conditions; cancel rules enforced | `VERIFIED` |
| `FEAT-012` | Persistent Order Lifecycle Simulator | `REQ-M2-13,16` | Phase 1 | `FEAT-011` | Timestamp-driven progression + persisted events; survives restarts | `VERIFIED` |
| `FEAT-013` | Remote Streamable HTTP MCP Server (`/mcp`) | `REQ-M3-01..06` | Phase 2 | `FEAT-003..012` | Official MCP SDK on `/mcp`, bearer auth, Zod input/output schemas | `VERIFIED` |
| `FEAT-014` | 8 Mandatory + 5 Supporting MCP Tools | `REQ-M3-07..10` | Phase 2 | `FEAT-013` | All 8 exact names + 5 helpers verified via official MCP Client SDK | `VERIFIED` |
| `FEAT-015` | Genie Agent Orchestrator (via MCP Client) | `REQ-M4-01..08` | Phase 3 | `FEAT-014` | Connects to `/mcp` via `@ai-sdk/mcp`; multi-turn, clarify, confirm, injection-safe | `VERIFIED` |
| `FEAT-016` | Streaming Chat & Tool Trace API | `REQ-M4-09` | Phase 3 | `FEAT-015` | Streams deltas, tool calls, tool results, recommendations, preview, and cart state events | `VERIFIED` |
| `FEAT-017` | Next.js Web App (Auth, Browse, Profile, Orders) | `REQ-M1`, `REQ-M2` | Phase 4 | `FEAT-003..012` | Responsive pages for auth, restaurants, menus, profile, history, tracking | `NOT STARTED` |
| `FEAT-018` | Genie Workspace UI (Chat, Trace, Live Cart) | `REQ-M4-09` | Phase 4 | `FEAT-016`, `FEAT-017` | 3-pane layout with streaming chat, food cards, trace, preview & confirm buttons | `NOT STARTED` |
| `FEAT-019` | Security & Deterministic Eval Suite (Layer A) | `REQ-M5`, `REQ-M6` | Phase 5 | `FEAT-014` | Automated tests for all guardrails, IDOR, replay, concurrency, injections | `NOT STARTED` |
| `FEAT-020` | End-to-End Agent Eval Runner (Layer B, 40 intents) | `REQ-M6-03..05` | Phase 5 | `FEAT-015` | Runs ≥25 (target 40) `intents.json` cases; emits real metrics & failure logs | `NOT STARTED` |
| `FEAT-021` | Public Cloud Deployment & Smoke Audit | Rubric: Eng | Phase 7 | All P0 | Live Vercel + Railway/Render + Neon; public `/api/eval/token` & `/mcp` verified | `NOT STARTED` |

---

## 2. P1 — High-Value Features (Integrated into Phases 3–4)

| Feature ID | Feature Name | Phase | Dependencies | Acceptance Criteria Summary | Status |
|---|---|---|---|---|---|
| `FEAT-101` | Real-Time SSE Order Tracking Updates | Phase 1 / 4 | `FEAT-012` | Browser `EventSource` updates order stepper live without manual refresh | `IMPLEMENTED` (backend SSE route `/api/orders/:orderId/stream`; UI pending Phase 4) |
| `FEAT-102` | Persisted Conversation History Sidebar | Phase 3 / 4 | `FEAT-015` | Users can switch between past conversations and reload history | `IMPLEMENTED` (backend API ready; UI pending Phase 4) |
| `FEAT-103` | Order History & One-Click Reorder Check | Phase 4 | `FEAT-011`, `FEAT-017` | Past orders display snapshots; reorder checks current open/safety rules | `NOT STARTED` |
| `FEAT-104` | Visible Tool-Call Inspector Drawer | Phase 4 | `FEAT-016` | Expandable JSON inputs/outputs & latency per MCP tool call | `NOT STARTED` |

---

## 3. P2 — Bonus Features (Phase 6 — ONLY After All P0/P1 Gates Pass)

| Feature ID | Feature Name | Priority Order | Acceptance Criteria Summary | Status |
|---|---|---|---|---|
| `FEAT-201` | Preference Memory from Past Orders | 1 | Surface favorite cuisines/spice level as soft defaults (never override safety) | `NOT STARTED` |
| `FEAT-202` | Live Tracking Map/Timeline Polish | 2 | Animated progress bar & countdown ETA | `NOT STARTED` |
| `FEAT-203` | Hinglish Natural-Language Support | 3 | Understands mixed Hindi-English phrases (*"teekha veg khana 300 ke andar"*) | `NOT STARTED` |
| `FEAT-204` | Voice Input & Output | 4 | Web Speech API / Whisper dictation + optional TTS toggle | `NOT STARTED` |
| `FEAT-205` | Time-of-Day Smart Suggestions | 5 | Breakfast/lunch/dinner/late-night contextual prompts | `NOT STARTED` |
| `FEAT-206` | Group Ordering via Shared Cart Link | 6 | Shareable token link allowing collaborators to propose items under host diet/budget | `NOT STARTED` |
| `FEAT-207` | Weather-Based Recommendations | 7 | Mock/Open-Meteo weather-aware comfort food suggestions | `NOT STARTED` |

---

## 4. P3 — Proposed Differentiators (Optional Phase 6)

| Feature ID | Feature Name | Acceptance Criteria Summary | Status |
|---|---|---|---|
| `FEAT-301` | Interactive MCP Developer Playground | Built-in web UI panel to test `/mcp` tools directly with user's token | `NOT STARTED` |
| `FEAT-302` | Evaluation & Guardrail Audit Dashboard | Visual display of Layer A/B metrics and blocked injection attempts | `NOT STARTED` |
| `FEAT-303` | "Why This Matches" Dish Badges | Deterministic pill tags (`Veg ✓`, `Peanut-Free ✓`, `24 min ETA ✓`, `₹228 ≤ ₹300 ✓`) | `NOT STARTED` |
