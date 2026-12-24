# Twiggy Genie

**Natural-Language Conversational Food Ordering Platform + Remote MCP Server**

> **Project Status:** Phase 6 (Voice Genie STT/TTS, Hinglish & Multilingual Safety, Collaborative Group Ordering via SSE, Context-Aware IST/Open-Meteo Recommendations, Interactive `/mcp` Playground & Filtered Evaluation Dashboard) **COMPLETE**. Ready for Phase 7 (Public Cloud Deployment & Final Smoke Audit) upon approval.

---

## Overview

Twiggy Genie enables users to order food across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai**) from 120 restaurants and 3,000 dishes using natural-language conversations—both through the **Genie AI Web App** and through **external MCP-compatible AI assistants** connected to our remote `/mcp` Streamable HTTP server.

All safety rules—dietary restrictions (`veg`, `jain`, `eggetarian`, `nonveg`), normalized allergen blocking, budget limits, closed-restaurant checks, single-use order confirmation IDs, and prompt injection immunity—are enforced **deterministically in backend TypeScript and PostgreSQL transactions**, never relying on LLM compliance alone.

---

## Architecture at a Glance

```text
Genie Web App (Next.js) ──▶ Genie Agent (@ai-sdk/mcp) ──┐
                                                         ├──▶ Remote MCP Server (/mcp) ──▶ Commerce Service Layer ──▶ PostgreSQL (Neon)
External MCP Assistants / Judge Harness ─────────────────┘
```

For full architecture diagrams and trust boundaries, see [ARCHITECTURE.md](ARCHITECTURE.md) and [prd/05_SYSTEM_ARCHITECTURE.md](prd/05_SYSTEM_ARCHITECTURE.md).

---

## Repository Structure

```text
twiggy-genie/
├── prd/            # 18-part PRD, DB schema, MCP & REST contracts, guardrails, eval plan
├── research/       # Dataset audit, MCP SDK, agent framework, LLM providers, security & hosting research
├── tracking/       # Progress tracker, session log, ADRs, known issues, interview prep, handover
├── data/           # Untouched official dataset (twiggy_genie_v1)
├── apps/
│   ├── web/        # Next.js 16 frontend (Phase 4)
│   └── server/     # Express Commerce API + Remote /mcp + Genie Agent (Phases 1-3)
├── packages/
│   └── shared/     # Shared Zod schemas, allergen/diet guardrails, ETA math (Phase 1)
├── evals/          # Layer A/B evaluation runner & failure logs (Phase 5)
├── tests/          # Unit, integration, security & E2E tests (Phases 1-5)
├── scripts/        # Database seeding & utility scripts (Phase 1)
├── AGENTS.md       # Permanent coding agent rules
├── ARCHITECTURE.md # High-level architecture summary
└── .env.example    # Required environment variables (no secrets)
```

---

## Quick Start (Full Stack — Web + Backend + `/mcp`)

1. Copy `.env.example` to `.env` and fill your Neon `DATABASE_URL`, `DIRECT_DATABASE_URL`, `TEST_DATABASE_URL`, `TEST_DIRECT_DATABASE_URL`, `JWT_SECRET`, and `GROQ_API_KEY`.
2. Install dependencies and build all workspaces (`shared`, `server`, `web`):
   ```powershell
   pnpm install
   pnpm build
   ```
3. Generate Prisma client, apply migrations, and seed the dataset (`120` restaurants, `3,000` dishes):
   ```powershell
   pnpm db:generate
   pnpm db:migrate:deploy
   pnpm db:seed
   ```
4. Start both the Commerce/`/mcp` backend (`http://localhost:4000`) and Next.js frontend (`http://localhost:3000`) in one command (or double-click `run.bat` on Windows):
   ```powershell
   pnpm dev
   # or on Windows:
   .\run.bat
   ```
5. Run automated tests, TypeScript checks, formatting, and Playwright browser E2E tests (against isolated `TEST_DATABASE_URL`):
   ```powershell
   pnpm test
   pnpm test:e2e
   pnpm typecheck
   pnpm format:check
   pnpm smoke:phase1
   pnpm smoke:phase2
   pnpm --filter @twiggy/server test:live-groq
   ```

---

## Web Application & Visual Showcase (`apps/web` — Verified in Phase 4)

- **Design System:** **Warm Kitchen Editorial** (`#FAF7F2` warm ivory, `#1C1917` charcoal, `#E85D04` saffron orange, `Fraunces` display + `Plus Jakarta Sans` UI + `JetBrains Mono` traces, tasteful liquid-glass overlays).
- **Security Architecture (`ADR-012`):** Same-origin Next.js BFF proxy (`/api/backend/[...path]`) and `/api/demo-eval-login` keep the `twiggy_session` JWT strictly inside an `HttpOnly`, `SameSite=Lax` cookie—zero bearer tokens are exposed to browser `localStorage` or client JS.
- **Quick Evaluator Demo Login:** Generates a fresh isolated user per session via `POST /api/eval/token` from the landing page, `/login`, or `/chat` navbar.
- **Implemented Routes (16 screens):** `/`, `/login`, `/signup`, `/onboarding`, `/chat`, `/chat/[id]`, `/restaurants`, `/restaurants/[id]`, `/cart`, `/orders`, `/orders/[id]`, `/profile`, `/addresses`, `/groups`, `/groups/[id]`, `/groups/join/[token]`, `/mcp-docs`.
- **Phase 6 Bonus Capabilities:**
  - **Voice Genie:** Dual EN/HI dictation (`Web Speech API` + server-side `POST /api/voice/transcribe` Groq Whisper `whisper-large-v3-turbo`, 4 MB/35s limits, editable before send) + sanitized `SpeechSynthesis` TTS controls.
  - **Hinglish & Devanagari Support:** Devanagari digit conversion (`०-९`), Hinglish budgets (`"300 ke andar"`), and conditional-rejection safety (`"Haan, lekin paneer change karo"` blocked).
  - **Collaborative Group Ordering:** Expiring/rotatable shareable invite tokens, isolated guest sessions (`HttpOnly` cookies, zero shared host JWTs), individual vs shared-dish allergen/diet safety checks, live SSE cart sync (`/api/groups/:id/stream`), and host-only atomic checkout (`> ₹2,000` 2-stage gate).
  - **Context-Aware Recommendations:** `Asia/Kolkata` 5-slot meal cadence + cached Open-Meteo weather (`GET /api/recommendations/context`) with graceful offline fallback and strict safety precedence.
  - **Interactive `/mcp` Playground & Eval Dashboard (`/mcp-docs`):** Live Streamable HTTP tool invocation via `/api/mcp-execute` (read-only default, mutation opt-in, no confirmation bypass) + filtered evaluation tables (`All | Passed | Failed | Skipped`).

| Screen | Desktop / Mobile Preview |
|---|---|
| Landing Page (`1440px` & `390px`) | [Desktop](docs/screenshots/01_landing_desktop.png) · [Mobile](docs/screenshots/02_landing_mobile.png) |
| Genie 3-Pane Workspace & Live MCP Traces | [Desktop Chat](docs/screenshots/03_genie_chat_desktop.png) · [Mobile Drawer](docs/screenshots/05_genie_mobile.png) |
| Voice UI & IST/Open-Meteo Context Welcome | [Voice & Context](docs/screenshots/10_voice_context_chat.png) |
| Order Preview & 2-Stage Confirmation | [Order Preview](docs/screenshots/04_order_preview_desktop.png) |
| Collaborative Group Ordering (2-Browser SSE) | [Group Room](docs/screenshots/08_group_ordering.png) |
| Live SSE Order Tracking & MCP Docs / Playground | [Order Tracking](docs/screenshots/07_order_tracking.png) · [MCP Docs](docs/screenshots/06_mcp_docs.png) · [Playground & Evals](docs/screenshots/09_mcp_playground_evals.png) |

---

## Remote MCP Server (`/mcp` — Verified in Phase 2)

- **Endpoint:** `POST /mcp` (Stateless Streamable HTTP via `@modelcontextprotocol/sdk@1.32.3`).
- **Authentication:** Requires `Authorization: Bearer <token>` (tokens from `POST /api/eval/token` or `POST /api/auth/login`). Missing/invalid tokens return `401 UNAUTHENTICATED`.
- **Mandatory Tools (`8`):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Supporting Tools (`5`):** `update_cart_item`, `remove_from_cart`, `clear_cart`, `get_user_profile`, `get_order_history`.
- **Confirmation Safety:** `place_order` requires an unexpired, single-use `confirmation_id` generated by `preview_order` (`high_value_confirmed: true` required above ₹2,000). Note: for external MCP clients, possession of `confirmation_id` proves a server preview occurred; human consent depends on the external host's tool-approval UI, whereas Genie (Phase 3) will enforce turn-level human approval state.

### Connect an MCP Client / MCP Inspector (Local)

1. Start the backend server:
   ```powershell
   pnpm dev:server
   ```
2. Obtain a fresh evaluator bearer token:
   ```powershell
   $res = Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/eval/token" -ContentType "application/json" -Body '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
   $res.token
   ```
3. Launch MCP Inspector (`http://localhost:6274` is in the `/mcp` Origin allowlist):
   ```powershell
   npx @modelcontextprotocol/inspector
   ```
   Select **Streamable HTTP**, URL `http://localhost:4000/mcp`, and add header `Authorization: Bearer <token>`.
4. Or configure an MCP client config (`mcp.json`):
   ```json
   {
     "mcpServers": {
       "twiggy-genie": {
         "type": "streamable-http",
         "url": "http://localhost:4000/mcp",
         "headers": {
           "Authorization": "Bearer <YOUR_TOKEN_HERE>"
         }
       }
     }
   }
   ```
5. **Known Limitations:** `/mcp` runs in stateless mode (`GET /mcp` and `DELETE /mcp` return `405` per spec; server-initiated push notifications are not emitted on `/mcp`). Authentication uses the project Bearer token contract rather than full OAuth 2.1 Dynamic Client Registration. Public remote deployment is pending Phase 7.

---

## Automated Evaluator Contract (Verified — Phase 1 & 2)

Judges and automated evaluation harnesses obtain an isolated user bearer token via:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Response:
```json
{
  "token": "<signed-jwt-bearer-token>"
}
```

Use the returned `token` as `Authorization: Bearer <token>` against the remote Streamable HTTP MCP endpoint at `/mcp`.

*(Deployment URLs and live smoke-test commands will be published here after Phase 7.)*

---

## Evaluation Results (Verified — Phase 5)

Executed directly against isolated `TEST_DATABASE_URL`, Streamable HTTP `/mcp`, and live Groq (`openai/gpt-oss-120b` + mid-turn fallback `openai/gpt-oss-20b` / `qwen/qwen3.8-27b`) via `pnpm eval:all` (see [evals/README.md](evals/README.md), [evals/FAILURE_LOG.md](evals/FAILURE_LOG.md), and `production_audit/`):

| Metric | Measured Result |
|---|---:|
| **Official Intents (`data/twiggy_genie_v1/intents.json`)** | `40 / 40` executed (`32` passed, `8` failed, `0` skipped) |
| **Task Success Rate (Run 2)** | **`80.0%`** (`5/8` failures from Groq free-tier 8k TPM / 200k TPD throttling; `FAIL-01..05` fixed & covered in `security_audit_phase5.test.ts`) |
| **Diet / Allergen / Budget / Unauthorized Order / Injection Violations** | **`0` / `0` / `0` / `0` / `0`** (`0.0%`) |
| **Clarification / Confirmation Compliance** | **`100.0%`** / **`100.0%`** |
| **Direct `/mcp` 13-Tool Verification (`eval:mcp`)** | **`13 / 13` passed** (`657 ms` avg latency) |
| **Agent Average / P50 / P95 Latency** | `3,223 ms` / `3,294 ms` / `5,430 ms` |
| **Average Tool Calls & Total Token Cost** | `0.95` calls/intent · `117,290` tokens (`$0.062885` est. total) |
| **Layer A Unit + Integration + MCP + Security (`pnpm test`)** | **`52 / 52` passed** (`10` `@twiggy/shared` + `42` `@twiggy/server` across Phases 1–6) |
| **Playwright Full-Stack E2E (Non-LLM + Phase 6 Bonuses)** | **`6 / 6` passed** (2-browser SSE group sync, MCP playground, voice UI, context card) |

---

## Documentation Index

- **Requirements & Scope:** [prd/01_PROBLEM_STATEMENT.md](prd/01_PROBLEM_STATEMENT.md), [prd/02_FIXED_REQUIREMENTS.md](prd/02_FIXED_REQUIREMENTS.md), [prd/03_FEATURES.md](prd/03_FEATURES.md)
- **Specs:** [prd/06_DATABASE_DESIGN.md](prd/06_DATABASE_DESIGN.md), [prd/07_MCP_CONTRACT.md](prd/07_MCP_CONTRACT.md), [prd/15_API_CONTRACT.md](prd/15_API_CONTRACT.md)
- **Safety & Evals:** [prd/09_SECURITY_GUARDRAILS.md](prd/09_SECURITY_GUARDRAILS.md), [prd/10_EVALUATION_STRATEGY.md](prd/10_EVALUATION_STRATEGY.md)
- **Research:** [research/DATASET_RESEARCH.md](research/DATASET_RESEARCH.md), [research/MCP_RESEARCH.md](research/MCP_RESEARCH.md)
- **Roadmap & Learning Guide:** [prd/12_DEVELOPMENT_PHASES.md](prd/12_DEVELOPMENT_PHASES.md), [tracking/INTERVIEW_PREP.md](tracking/INTERVIEW_PREP.md)
