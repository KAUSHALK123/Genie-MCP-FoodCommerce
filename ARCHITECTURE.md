# Architecture Summary — Twiggy Genie

This file summarizes the high-level architecture of Twiggy Genie. Full specifications and all 12 Mermaid diagrams live in [prd/05_SYSTEM_ARCHITECTURE.md](prd/05_SYSTEM_ARCHITECTURE.md).

---

## Core Components

1. **`apps/web` (Next.js 16 + React 19 + Tailwind CSS v4 + Framer Motion — Implemented in Phase 4)**
   - **Warm Kitchen Editorial** UI across 13+ routes (`/`, `/login`, `/signup`, `/onboarding`, `/chat`, `/chat/[id]`, `/restaurants`, `/restaurants/[id]`, `/cart`, `/orders`, `/orders/[id]`, `/profile`, `/addresses`, `/mcp-docs`).
   - **3-Pane Genie Workspace:** Left collapsible conversation rail (`SafeMarkdown` + persisted history), center streaming SSE chat + dish cards + expandable `ToolTracePanel` + `OrderPreviewCard` (with 1-stage and `> ₹2,000` 2-stage HITL controls), and right `LiveCartPanel` synced via `cart_sync` events and REST.
   - **Same-Origin BFF Cookie Proxy (`/api/backend/[...path]`, `/api/demo-eval-login`, `/api/mcp-discover`):** Keeps the `twiggy_session` JWT in an `HttpOnly` cookie, strips raw tokens from JSON payloads, and pipes `text/event-stream` (`POST /api/chat` and `GET /api/orders/:id/stream`) without buffering.
   - Deployed on **Vercel**.

2. **`apps/server` (Express 5 + TypeScript — Single Deployable Backend Process)**
   - **Commerce REST API (`/api/*`):** Auth (Argon2id + JWT), Profile/Addresses, `POST /api/eval/token`, Restaurant/Menu search, ETA calculator, Cart management, Atomic checkout & confirmation tokens, Timestamp-driven Order Simulator + SSE stream. *(Implemented in Phase 1)*
   - **Remote MCP Server (`/mcp`):** Official `@modelcontextprotocol/sdk@1.32.3` over stateless Streamable HTTP (`apps/server/src/mcp/`) with per-user Bearer JWT auth, Origin DNS-rebinding guard, Zod input/output schemas, `structuredContent`, 8 mandatory tools + 5 supporting tools calling `services/commerce.ts`. *(Implemented in Phase 2)*
   - **Genie Agent Orchestrator (`/api/chat` & `/api/conversations/*`):** Vercel AI SDK (`ai@7.1.17`) + Groq (`@ai-sdk/groq@4.0.101`, `openai/gpt-oss-120b` primary with automatic mid-turn fallback to `openai/gpt-oss-20b` and `qwen/qwen3.8-27b`) + **`@ai-sdk/mcp@2.0.121` client** connecting over HTTP to `/mcp` with the user's Bearer token, turn-boundary consent gate, circuit breaker, and PostgreSQL persistence (`conversations`, `conversation_messages`, `tool_execution_logs`). *(Implemented in Phase 3)*
   - Deployed on **Railway** (or **Render**).

3. **`packages/shared`**
   - Shared Zod validation schemas, canonical dietary compatibility matrix, allergen alias normalizer, Haversine ETA helpers, and canonical error codes.

4. **Database (`Neon PostgreSQL` + `Prisma 7`)**
   - 17 normalized entities preserving dataset IDs (`R001..R120`, `D0001..D3000`), exact integer paise money (`pricePaise`), single-use `order_confirmations`, atomic transactions, and persisted order status events.

---

## Architectural Invariants

- **Protocol Parity:** Genie never bypasses `/mcp`; it uses the exact same remote MCP endpoint as external AI assistants.
- **Deterministic Safety:** Allergen blocking, diet enforcement, budget ceilings, closed-restaurant blocking, cross-user IDOR isolation, confirmation expiry/replay, and `> ₹2,000` second confirmation live in backend TypeScript + PostgreSQL transactions.
- **Prompt Injection Immunity:** Restaurant descriptions are isolated as untrusted data; tools never accept spoofed `userId`, arbitrary addresses, or `skip_confirmation` flags.
- **Restart-Safe Order Simulation:** Lifecycle transitions (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) are computed deterministically from persisted database timestamps.
