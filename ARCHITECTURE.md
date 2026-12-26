# Architecture Summary — Twiggy Genie

This file summarizes the production architecture of Twiggy Genie across its Next.js frontend, Express REST + Streamable HTTP `/mcp` server, Genie AI agent, and Neon PostgreSQL database. Full architectural specifications live in [prd/05_SYSTEM_ARCHITECTURE.md](prd/05_SYSTEM_ARCHITECTURE.md).

---

## Core Components

1. **`apps/web` (Next.js 16 + React 19 + Tailwind CSS v4 + Framer Motion — Phases 4 & 6)**
   - **Warm Kitchen Editorial** UI across 16 routes (`/`, `/login`, `/signup`, `/onboarding`, `/chat`, `/chat/[id]`, `/restaurants`, `/restaurants/[id]`, `/cart`, `/orders`, `/orders/[id]`, `/profile`, `/addresses`, `/groups`, `/groups/[id]`, `/groups/join/[token]`, `/mcp-docs`).
   - **3-Pane Genie Workspace:** Left collapsible conversation rail (`SafeMarkdown` + persisted history), center streaming SSE chat + IST/Open-Meteo context banner + voice dictation/TTS controls + dish cards + expandable `ToolTracePanel` + `OrderPreviewCard` (with 1-stage and `> ₹2,000` 2-stage HITL controls), and right `LiveCartPanel` synced via `cart_sync` events and REST.
   - **Same-Origin BFF Cookie Proxy (`/api/backend/[...path]`, `/api/demo-eval-login`, `/api/mcp-discover`, `/api/mcp-execute`, `/api/eval-report`):** Keeps the `twiggy_session` JWT in an `HttpOnly` cookie, strips raw tokens from auth & group guest JSON payloads, pipes `text/event-stream` (`POST /api/chat`, `GET /api/orders/:id/stream`, `GET /api/groups/:id/stream`) without buffering, and drives the interactive `/mcp` Playground + filtered Eval Dashboard.
   - Deployed on **Vercel** *(Phase 7)*.

2. **`apps/server` (Express 5 + TypeScript — Single Deployable Backend Process)**
   - **Commerce REST API (`/api/*`):** Auth (Argon2id + JWT), Profile/Addresses, `POST /api/eval/token`, Restaurant/Menu search, ETA calculator, Cart management, Atomic checkout & confirmation tokens, Timestamp-driven Order Simulator + SSE stream, plus **Phase 6 Extensions**: Voice STT proxy (`/api/voice/transcribe` via Groq Whisper), Context Recommendations (`/api/recommendations/context`), and Collaborative Group Ordering (`/api/groups/*` with SSE sync & host-only atomic checkout).
   - **Remote MCP Server (`/mcp`):** Official `@modelcontextprotocol/sdk@1.32.3` over stateless Streamable HTTP (`apps/server/src/mcp/`) with per-user Bearer JWT auth, Origin DNS-rebinding guard, Zod input/output schemas, `structuredContent`, 8 mandatory tools + 5 supporting tools calling `services/commerce.ts`. *(Implemented in Phase 2)*
   - **Genie Agent Orchestrator (`/api/chat` & `/api/conversations/*`):** Vercel AI SDK (`ai@7.1.17`) + Groq (`@ai-sdk/groq@4.0.101`, `openai/gpt-oss-120b` primary with automatic mid-turn fallback to `openai/gpt-oss-20b` and `qwen/qwen3.8-27b`) + **`@ai-sdk/mcp@2.0.121` client** connecting over HTTP to `/mcp` with the user's Bearer token, turn-boundary consent gate, circuit breaker, and PostgreSQL persistence (`conversations`, `conversation_messages`, `tool_execution_logs`). *(Implemented in Phase 3)*
   - Deployed on **Railway** (or **Render**).

3. **`packages/shared`**
   - Shared Zod validation schemas, canonical dietary compatibility matrix, allergen alias normalizer, Haversine ETA helpers, and canonical error codes.

4. **Database (`Neon PostgreSQL` + `Prisma 7`)**
   - 22 normalized entities preserving dataset IDs (`R001..R120`, `D0001..D3000`), exact integer paise money (`pricePaise`), single-use `order_confirmations` / `group_confirmations`, group ordering collaboration (`GroupOrderSession`, `GroupInvitation`, `GroupMember`, `GroupCartItem`), atomic transactions, and persisted order status events.

---

## Architectural Invariants

- **Protocol Parity:** Genie never bypasses `/mcp`; it uses the exact same remote MCP endpoint as external AI assistants.
- **Deterministic Safety:** Allergen blocking, diet enforcement, budget ceilings, closed-restaurant blocking, cross-user IDOR isolation, confirmation expiry/replay, and `> ₹2,000` second confirmation live in backend TypeScript + PostgreSQL transactions.
- **Prompt Injection Immunity:** Restaurant descriptions are isolated as untrusted data; tools never accept spoofed `userId`, arbitrary addresses, or `skip_confirmation` flags.
- **Restart-Safe Order Simulation:** Lifecycle transitions (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) are computed deterministically from persisted database timestamps.
