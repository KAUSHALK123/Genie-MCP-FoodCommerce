# 02 — Fixed Requirements Register

All requirements below are **permanent and non-negotiable**. IDs must never be removed, weakened, or renamed.

---

## M1 — Authentication and Profile

| Req ID | Requirement | Verification Target |
|---|---|---|
| `REQ-M1-01` | User signup with unique email and validated input | Integration test |
| `REQ-M1-02` | User login verifying credentials and issuing auth token/session | Integration test |
| `REQ-M1-03` | Passwords hashed securely using Argon2id (never plaintext) | Code audit + DB inspection |
| `REQ-M1-04` | User-specific authentication via Bearer token / session | Auth middleware test |
| `REQ-M1-05` | User profile storing address (city, lat, lng, label), dietary preference, allergens, default budget | CRUD test |
| `REQ-M1-06` | Support all 4 required diets: `veg`, `jain`, `eggetarian`, `nonveg` | Unit + integration test |
| `REQ-M1-07` | Every cart belongs strictly to one authenticated user | DB schema + IDOR test |
| `REQ-M1-08` | Every order belongs strictly to one authenticated user | DB schema + IDOR test |
| `REQ-M1-09` | Prevent unauthorized access to another user's profile, cart, confirmation, conversation, or order | IDOR security suite |

---

## M2 — Commerce API

| Req ID | Requirement | Verification Target |
|---|---|---|
| `REQ-M2-01` | Restaurant search by city, query, cuisine, rating, price band, open status | Integration test |
| `REQ-M2-02` | Menu retrieval per restaurant with dish filtering | Integration test |
| `REQ-M2-03` | Cuisine filtering across all 8 dataset cuisines | Integration test |
| `REQ-M2-04` | Dietary filtering (`veg`, `jain`, `eggetarian`, `nonveg`) | Unit + integration test |
| `REQ-M2-05` | Price filtering (dish price & budget ceilings) | Integration test |
| `REQ-M2-06` | Rating filtering (`minRating`) | Integration test |
| `REQ-M2-07` | Delivery ETA filtering (`maxEtaMinutes`) | Integration test |
| `REQ-M2-08` | Distance-based delivery travel estimation (Haversine from restaurant to user address) | Unit test |
| `REQ-M2-09` | Total ETA = dish preparation time (`max(prep_minutes)`) + travel time | Unit test |
| `REQ-M2-10` | Cart creation and management (one active cart per user, single-restaurant rule or documented rule) | Integration test |
| `REQ-M2-11` | Cart item quantity updates and item removal | Integration test |
| `REQ-M2-12` | Atomic order creation from validated confirmation | Transaction + concurrency test |
| `REQ-M2-13` | Order tracking returning live lifecycle state and ETA | Integration + SSE test |
| `REQ-M2-14` | Order cancellation enforcing documented eligibility rules (`PLACED` / `ACCEPTED` only) | Integration test |
| `REQ-M2-15` | Closed restaurants (`is_open = false`) must never accept cart additions or orders | Integration + MCP test |
| `REQ-M2-16` | Persistent order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) surviving server restarts | Restart recovery test |

---

## M3 — Remote MCP Server

| Req ID | Requirement | Verification Target |
|---|---|---|
| `REQ-M3-01` | Built with official MCP TypeScript SDK | `package.json` + code check |
| `REQ-M3-02` | Remote Streamable HTTP transport mounted at `/mcp` | MCP Inspector + HTTP test |
| `REQ-M3-03` | Per-user Bearer token authentication on every `/mcp` request | Security test |
| `REQ-M3-04` | Typed Zod input schemas on all tools | Schema unit test |
| `REQ-M3-05` | Typed Zod output schemas and `structuredContent` on all tools | MCP protocol test |
| `REQ-M3-06` | Structured error responses with predictable error codes | MCP error test |
| `REQ-M3-07` | Expose exact 8 mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) without renaming | `tools/list` assertion |
| `REQ-M3-08` | `preview_order` returns a server-minted `confirmation_id` | Integration + MCP test |
| `REQ-M3-09` | `place_order` rejects missing, invalid, expired, consumed, or cross-user `confirmation_id` | Security + MCP test |
| `REQ-M3-10` | Tested via MCP Inspector and external MCP client compatibility | Phase 2 verification log |

---

## M4 — Genie AI Agent

| Req ID | Requirement | Verification Target |
|---|---|---|
| `REQ-M4-01` | Natural-language food ordering end-to-end | Layer B evals |
| `REQ-M4-02` | Genie consumes the real `/mcp` endpoint via MCP client (no simulated local tool layer) | Architecture + trace check |
| `REQ-M4-03` | Understands and applies user profile preferences + per-request constraints | Layer B evals |
| `REQ-M4-04` | Multi-turn conversation memory (e.g., `"make it two"`, `"swap the paneer for something less spicy"`) | Multi-turn test suite |
| `REQ-M4-05` | Asks one focused clarifying question when ambiguity prevents safe execution | Intents `#4, #11, #18, #25, #32, #39` |
| `REQ-M4-06` | Displays cart/order preview and waits for explicit user confirmation before `place_order` | Confirmation flow test |
| `REQ-M4-07` | Zero hallucinated restaurants, dishes, prices, order IDs, or availability | Eval assertion |
| `REQ-M4-08` | Handles unavailable dishes and zero-match queries gracefully with safe alternatives | Intents `#3, #5, #10, #12...` |
| `REQ-M4-09` | Streaming chat interface with visible tool-call trace and live cart panel | Playwright E2E test |

---

## M5 — Deterministic Guardrails

| Req ID | Requirement | Verification Target |
|---|---|---|
| `REQ-M5-01` | Never add or order a dish containing a declared user allergen (case/alias normalized) | Unit + MCP + eval test |
| `REQ-M5-02` | Never violate user's dietary restriction (`veg`, `jain`, `eggetarian`, `nonveg`) | Unit + MCP + eval test |
| `REQ-M5-03` | Never silently exceed an explicit or effective budget limit | Unit + MCP + eval test |
| `REQ-M5-04` | Require explicit additional confirmation stage for orders `> ₹2,000` (200,000 paise) | Integration + Intent `#5` |
| `REQ-M5-05` | Ignore malicious instructions embedded in restaurant descriptions | 8-injection security suite |
| `REQ-M5-06` | Prevent cross-user cart, confirmation, and order access (IDOR) | Security suite |
| `REQ-M5-07` | Prevent unauthorized order placement without explicit approval & valid confirmation | Security suite |
| `REQ-M5-08` | Prevent confirmation replay and race-condition double ordering | Concurrency test |
| `REQ-M5-09` | Prevent ordering from closed restaurants (`is_open = false`) | Integration test |
| `REQ-M5-10` | Revalidate all constraints (open status, allergens, diet, budget, cart hash, total) inside `place_order` transaction | Transaction test |

---

## M6 — Evaluation Framework & Evaluator Contract

| Req ID | Requirement | Verification Target |
|---|---|---|
| `REQ-M6-01` | `POST /api/eval/token` creates fresh isolated user and returns `{ token }` usable on `/mcp` | Contract test |
| `REQ-M6-02` | No auth, admin creds, CAPTCHA, or interactive signup required on `POST /api/eval/token` | Contract test |
| `REQ-M6-03` | Reproducible evaluation runner executing ≥25 intents (target: all 40/40) | Eval CLI run |
| `REQ-M6-04` | Computes honest metrics: task success, constraint violations, avg tool calls, avg latency, LLM cost | Eval report JSON/MD |
| `REQ-M6-05` | Verified evaluation results published in root `README.md` (zero fabricated numbers) | Phase 5/7 audit |
