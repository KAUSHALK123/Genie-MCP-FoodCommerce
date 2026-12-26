# 01 — Problem Statement & Official Contract

This document preserves the official problem statement, mandatory boundaries, evaluator contract, scoring rubric, and clear separation between **official requirements** and **our proposed enhancements**.

---

## 1. Official Problem Statement Summary

- **Platform:** Twiggy, a food delivery platform operating across 6 Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`) with 120 restaurants and 3,000 dishes.
- **Core Objective:** Enable natural-language food ordering via both Twiggy's own AI assistant (**Genie**) and **external MCP-compatible AI assistants**.
- **Example Prompt:** `"Order something spicy under ₹300 that arrives within 30 minutes. I am vegetarian and allergic to peanuts."`
- **Three Required Components:**
  1. Twiggy Commerce API
  2. Twiggy Remote MCP Server (`/mcp`, Streamable HTTP, official MCP SDK)
  3. Genie AI-powered web application (consuming the exact same MCP tools—no separate simulated tool layer)
- **Simulation Boundary:** Food ordering, carts, confirmations, and status transitions are real inside our PostgreSQL-backed system; physical cooking and rider transit are simulated via a persistent order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).

---

## 2. Official Mandatory Requirements vs Proposed Enhancements

| Area | Official Mandatory Scope (Non-Negotiable) | Our Proposed Enhancements (Clearly Marked) |
|---|---|---|
| **M1: Auth & Profile** | Signup, login, secure password hashing, per-user auth, profile (address, diet, allergens, default budget), 4 diet types (`veg`, `jain`, `eggetarian`, `nonveg`), strict per-user cart/order isolation. | Saved multi-address book; Argon2id hashing; HttpOnly browser session handling + JWT bearer tokens. |
| **M2: Commerce API** | Restaurant search, menu retrieval, filters (cuisine, diet, price, rating, ETA), Haversine distance + prep ETA, cart CRUD, order create/track/cancel, closed-restaurant blocking, persistent lifecycle simulator. | Configurable travel speed assumption (20 km/h city average) & 1.3x road factor; SSE order tracking stream. |
| **M3: MCP Server** | Official MCP SDK, remote `/mcp` Streamable HTTP endpoint, per-user bearer auth, typed input/output schemas, structured results, proper errors, 8 exact mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), confirmation ID from `preview_order` required by `place_order`, MCP Inspector + external client testing. | 5 minimal supporting tools (`update_cart_item`, `remove_from_cart`, `clear_cart`, `get_user_profile`, `get_order_history`) to ensure clean multi-turn cart edits and profile inspection. |
| **M4: Genie Agent** | NL ordering via remote MCP tools, preferences, multi-turn context (`"make it two"`, `"swap the paneer..."`), 1 focused clarifying question on ambiguity, cart preview + explicit confirmation, zero hallucinated items/prices, graceful empty-match handling, streaming chat, visible tool trace, live cart panel. | Interactive quick-reply chips for clarifications; inline high-value (`> ₹2,000`) confirmation modal/control. |
| **M5: Guardrails** | Deterministic code enforcement: allergen block, diet enforcement, budget protection, `> ₹2,000` extra confirmation, prompt injection immunity, no cross-user access, no confirmation replay, no closed-restaurant orders, pre-order revalidation. | Allergen alias normalizer (`peanuts → peanut`, `lactose → dairy`, etc.); atomic conditional DB confirmation lock. |
| **M6: Evaluations** | Reproducible eval covering ≥25 of 40 intents; report task success rate, constraint violation count/rate, avg tool calls, avg latency, LLM cost in root README. | Target all 40/40 intents; split Layer A (deterministic) vs Layer B (E2E LLM); P50/P95 latency & security-specific rates. |

---

## 3. Non-Negotiable Automated Evaluator Contract

- **Endpoint:** `POST /api/eval/token`
- **Access:** Publicly callable without existing account, admin credentials, CAPTCHA, or interactive signup.
- **Request Body:**
  ```json
  {
    "diet": "veg",
    "allergens": ["peanuts"],
    "city": "Bengaluru",
    "budget": 500
  }
  ```
- **Supported `diet` values:** `"veg"`, `"jain"`, `"eggetarian"`, `"nonveg"` (note: `"eggetarian"` maps internally to dataset `veg_type` compatibility `veg` + `egg`).
- **Response Body:**
  ```json
  {
    "token": "generated-user-token"
  }
  ```
- **Token Behavior:** Creates an isolated fresh user with the supplied profile (and deterministic city-center default coordinates/address) and returns a signed bearer token directly usable on `/mcp`.

---

## 4. Official Scoring Rubric & Prioritization

| Evaluation Area | Base Points | Priority Weighting |
|---|---:|---|
| Authentication and data model | 10 | Core foundation |
| Commerce API | 15 | **Top 4 (70-pt core)** |
| MCP server | 20 | **Top 4 (70-pt core)** |
| Agent quality | 20 | **Top 4 (70-pt core)** |
| Guardrails | 15 | **Top 4 (70-pt core)** |
| Evaluations | 10 | Reproducible proof |
| Engineering | 10 | Code, tests, docs |
| **Total Base Score** | **100** | — |
| Bonus (Voice, Hinglish, Group, etc.) | Up to 30 | Only after 100-pt core is solid |

**Hidden Judge Tasks:** Judges will connect to our remote `/mcp` server and execute **15 hidden ordering tasks** specifically testing allergen traps, budget traps, and prompt-injected restaurant descriptions.

**Interview Walkthrough Expectation:** Be ready to walk through the architecture end-to-end, show live MCP + Genie ordering, and dissect **one real evaluation failure**, its root cause, fix, and regression test.
