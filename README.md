# Twiggy Genie

**Natural-Language Conversational Food Commerce + Authenticated Remote MCP Server**

> **Project Status:** **READY FOR DEPLOYMENT** (Phases 0–6 complete & locally verified; awaiting explicit user approval for GitHub publication and Vercel + Railway/Render public deployment).

---

## Overview

**Twiggy Genie** enables users to discover dishes and place food orders across **6 Indian cities** (*Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai*) spanning **120 restaurants** and **3,000 dishes** using natural-language conversations—both inside Twiggy's **Genie AI Web App** and through **external MCP-compatible AI hosts** (Cursor, Claude Desktop via `mcp-remote`, MCP Inspector, or automated judge harnesses).

### Key Differentiators
- **Protocol Parity (Zero Simulated Tools):** Genie never bypasses `/mcp` via private shortcuts; `apps/server` exposes a real `@modelcontextprotocol/sdk@1.32.3` Streamable HTTP server at `/mcp`, and Genie connects over HTTP using `@ai-sdk/mcp` with the user's own verified bearer token.
- **Deterministic Backend Safety (`REQ-M5`):** Dietary rules (`veg`, `jain`, `eggetarian`, `nonveg`), alias-normalized allergen blocking (`peanuts → peanut`, tree nuts, dairy, gluten, soy, egg, shellfish), budget caps, closed-restaurant blocking, single-use confirmation tokens (`> ₹2,000` 2-stage gate), and cross-user IDOR isolation are enforced in TypeScript and PostgreSQL transactions—never relying solely on LLM prompts.
- **BFF `HttpOnly` Cookie Security (`ADR-012`):** Next.js proxies REST and unbuffered SSE streams while keeping the `twiggy_session` JWT out of browser JavaScript and `localStorage`.
- **Exact Integer Money & Restart-Safe Lifecycle:** All currency operates in exact `pricePaise` (`₹1 = 100 paise`), and order states (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) derive from persisted database timestamps.

---

## Live Links *(Pending Deployment Approval)*

| Service | Status | Public URL |
|---|---|---|
| **GitHub Repository** | **Published** | [github.com/KAUSHALK123/Genie-MCP-FoodCommerce](https://github.com/KAUSHALK123/Genie-MCP-FoodCommerce) |
| **Web Frontend (Vercel)** | *Pending Deploy* | Pending deployment (`apps/web`) |
| **Commerce API & Genie Backend (Railway / Render)** | *Pending User Approval* | Pending deployment (`apps/server`) |
| **Remote MCP Endpoint (`/mcp`)** | *Pending User Approval* | `https://<pending-backend-domain>/mcp` |
| **Automated Evaluator Endpoint** | *Pending User Approval* | `POST https://<pending-backend-domain>/api/eval/token` |
| **Demo Walkthrough Script** | **Ready** | [demo/DEMO_SCRIPT.md](demo/DEMO_SCRIPT.md) |

*(Per submission integrity rules, placeholder URLs are marked pending until live deployment is approved and verified.)*

---

## Architecture Diagram

```mermaid
flowchart LR
  User["User Browser (Next.js 16)"] -->|"HttpOnly Cookie (BFF Proxy + SSE)"| Web["apps/web\n(/api/backend, /chat, /groups, /mcp-docs)"]
  Web -->|"REST + SSE + HTTP /mcp"| Agent["Genie Agent Orchestrator\n(Vercel AI SDK + Groq + @ai-sdk/mcp)"]
  Agent -->|"Tool Discovery & Calls (Bearer JWT)"| MCP["Remote Streamable HTTP MCP Server\n(/mcp — 13 Typed Tools)"]
  Ext["External MCP Hosts\n(Cursor / Claude via mcp-remote / Inspector / Judge)"] -->|"POST /api/eval/token -> Bearer JWT"| MCP
  MCP -->|"Direct Service Invocation"| Core["Commerce Services & Guardrails\n(Diet, Allergens, Budget, Atomic TX, ETA)"]
  Core -->|"Prisma 7 + @prisma/adapter-pg"| DB[("Neon Serverless PostgreSQL\n120 Restaurants · 3,000 Dishes")]
  Agent -.->|"Weather Heuristic (15m cache)"| Weather["Open-Meteo API"]
```

For detailed diagrams and trust boundaries, see [ARCHITECTURE.md](ARCHITECTURE.md) and [prd/05_SYSTEM_ARCHITECTURE.md](prd/05_SYSTEM_ARCHITECTURE.md).

---

## Features & Verified Bonus Capabilities

### Core Platform (`M1–M6`, `G1–G3`)
- **Authentication & Evaluator Contract (`M1`, `M6`):** Argon2id password hashing, revocable HS256 JWT sessions (`auth_sessions`), profile & address CRUD, and unauthenticated `POST /api/eval/token` creating isolated evaluator users cleanly.
- **Commerce Engine & Order Simulator (`M2`):** Multi-filter search (`city`, `cuisine`, `diet`, `allergens`, `price`, `rating`, `maxEtaMinutes`, `spiceLevel`), Haversine distance + prep ETA (`max(prep_minutes) + travel_minutes`), single-restaurant cart versioning, eligible `PLACED`/`ACCEPTED` cancellation, and real-time SSE lifecycle updates.
- **Genie AI Workspace (`M4`, `G1–G3`):** Warm Kitchen Editorial 3-pane UI with chunk-safe incremental SSE streaming, expandable `ToolTracePanel`, interactive `DishCard` actions, synchronized `LiveCartPanel`, and deterministic `OrderPreviewCard` (`1`-stage and `> ₹2,000` `2`-stage HITL confirmation).

### Bonus Features Verified (Phase 6)
- **Voice-Powered Genie:** Dual `EN`/`HI` dictation (`Web Speech API` + server-side `POST /api/voice/transcribe` Groq Whisper `whisper-large-v3-turbo`, `4 MB` / `35s` limits, memory-only, editable before send) + sanitized `SpeechSynthesis` playback.
- **Hinglish & Devanagari Support:** Devanagari numeral conversion (`०-९`), Hindi/Hinglish budget parsing (`"300 ke andar"`, `"budget 500 kar do"`), and conditional-rejection consent guards (`"Haan, lekin paneer change karo"` blocked).
- **Collaborative Group Ordering:** Expiring/rotatable invite links (`/groups/join/[token]`), isolated guest `HttpOnly` sessions (never exposing host JWT), individual vs cross-member `isShared` safety checks, live SSE cart sync (`/api/groups/:id/stream`), and host-only atomic checkout (`> ₹2,000` 2-stage gate).
- **Context-Aware Recommendations:** `Asia/Kolkata` 5-slot meal heuristics + cached Open-Meteo weather (`GET /api/recommendations/context`) with graceful offline fallback and strict safety precedence.
- **Interactive `/mcp` Playground & Evaluation Dashboard (`/mcp-docs`):** Live Streamable HTTP tool testing (`/api/mcp-execute`, read-only default + opt-in mutations + confirmation guard) and status-filtered evaluation metrics (`All | Passed | Failed | Skipped`).

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Framer Motion, Lucide Icons |
| **Backend & Agent** | Node.js 22 LTS, Express 5, Zod v4, Pino, Vercel AI SDK (`ai@7.1.17`), `@ai-sdk/groq` (`openai/gpt-oss-120b` → `openai/gpt-oss-20b` fallback), `@ai-sdk/mcp` |
| **MCP Server** | Official `@modelcontextprotocol/sdk@1.32.3` (Stateless `StreamableHTTPServerTransport` at `/mcp`) |
| **Database & Auth** | Neon Serverless PostgreSQL, Prisma 7 (`@prisma/adapter-pg`), Argon2id, `jose` JWT |
| **QA & Tooling** | pnpm Workspaces, Vitest, Supertest, Playwright Chromium, Prettier |

---

## Screenshots

| Screen | Capture |
|---|---|
| **Landing Page (`1440px` & `375px`)** | [Desktop](docs/screenshots/01_landing_desktop.png) · [Mobile](docs/screenshots/02_landing_mobile.png) |
| **Genie Workspace & Live MCP Traces** | [Desktop Chat](docs/screenshots/03_genie_chat_desktop.png) · [Mobile Drawer](docs/screenshots/05_genie_mobile.png) |
| **Voice Dictation & IST/Open-Meteo Context** | [Voice & Context](docs/screenshots/10_voice_context_chat.png) |
| **Order Preview & Explicit Approval** | [Order Preview](docs/screenshots/04_order_preview_desktop.png) |
| **Live SSE Order Tracking** | [Order Tracking](docs/screenshots/07_order_tracking.png) |
| **Collaborative Group Ordering (2-Session SSE)** | [Group Ordering](docs/screenshots/08_group_ordering.png) |
| **MCP Docs, Live Playground & Eval Dashboard** | [MCP Docs](docs/screenshots/06_mcp_docs.png) · [Playground & Evals](docs/screenshots/09_mcp_playground_evals.png) |

---

## Local Setup & One-Command Startup

### Prerequisites
- Node.js `v22+`, `pnpm` (`corepack enable`), and a Neon PostgreSQL project + Groq API key.

### Installation & Database Initialization
1. Copy the template and populate secrets (`.env` is gitignored — never commit it):
   ```powershell
   Copy-Item .env.example .env
   ```
   Fill `DATABASE_URL`, `DIRECT_DATABASE_URL`, `TEST_DATABASE_URL`, `TEST_DIRECT_DATABASE_URL`, a 64-char random `JWT_SECRET`, and `GROQ_API_KEY`.
2. Install, generate Prisma client, run migrations, and seed the dataset (`120` restaurants, `3,000` dishes):
   ```powershell
   pnpm install
   pnpm db:generate
   pnpm db:migrate:deploy
   pnpm db:seed
   ```
3. Build or start the full stack locally (`Web :3000` + `API & /mcp :4000`):
   ```powershell
   pnpm dev
   # or on Windows double-click / run:
   .\run.bat
   ```
   Press `Ctrl+C` in the terminal to stop both processes cleanly; run `run.bat` (or `pnpm dev`) again to restart.

### Verification Commands
```powershell
pnpm format:check     # Prettier formatting audit
pnpm build            # Compile @twiggy/shared, @twiggy/server, and Next.js production bundle
pnpm typecheck        # Strict tsc --noEmit across all 3 packages
pnpm test             # Vitest unit, integration, MCP, agent & security suite against TEST_DATABASE_URL
pnpm test:e2e         # Isolated Playwright E2E runner (Server :4010, Web :3010, TEST_DATABASE_URL)
```

---

## External MCP Client Configuration

### 1. Obtain an Isolated Evaluator Token
```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```
*(Replace `http://localhost:4000` with your deployed HTTPS backend domain once live.)*  
Response:
```json
{
  "token": "<YOUR_EVAL_TOKEN>"
}
```

### 2. Cursor (`~/.cursor/mcp.json` or `.cursor/mcp.json`)
Cursor supports Streamable HTTP remote servers natively:
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_EVAL_TOKEN>"
      }
    }
  }
}
```

### 3. Claude Desktop (`claude_desktop_config.json`)
Classic local `claude_desktop_config.json` expects `stdio` commands; bridge to remote HTTP using `mcp-remote` (or add a Custom Connector inside Claude settings UI):
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://localhost:4000/mcp",
        "--header",
        "Authorization:Bearer <YOUR_EVAL_TOKEN>"
      ]
    }
  }
}
```

### 4. MCP Inspector CLI
```powershell
npx @modelcontextprotocol/inspector
```
Select **Streamable HTTP**, set URL to `http://localhost:4000/mcp` (both `localhost:6274` and `https://inspector.modelcontextprotocol.io` are supported in `MCP_ALLOWED_ORIGINS`), and pass `Authorization: Bearer <YOUR_EVAL_TOKEN>`.

- **Mandatory Tools (`8`):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Supporting Tools (`5`):** `update_cart_item`, `remove_from_cart`, `clear_cart`, `get_user_profile`, `get_order_history`.
- **Confirmation Safety:** `place_order` strictly rejects requests without an unexpired, single-use `confirmation_id` from `preview_order` (plus `high_value_confirmed: true` above `₹2,000`).

---

## Evaluation & Test Results

Verified directly against isolated `TEST_DATABASE_URL`, Streamable HTTP `/mcp`, and live Groq (see [evals/README.md](evals/README.md), [evals/FAILURE_LOG.md](evals/FAILURE_LOG.md), and `production_audit/`):

| Metric | Observed Measurement |
|---|---:|
| **Official Intents (`data/twiggy_genie_v1/intents.json`)** | `40 / 40` executed (`32` passed, `8` failed, `0` skipped) |
| **Task Success Rate (Phase 5 Run 2)** | **`80.0%`** (`5/8` failures from Groq free-tier 8k TPM / 200k TPD throttling; `FAIL-01..05` fixed & regression-tested) |
| **Diet / Allergen / Budget / Unauthorized / Injection Violations** | **`0` / `0` / `0` / `0` / `0`** (`0.0%`) |
| **Clarification / Confirmation Compliance** | **`100.0%`** / **`100.0%`** |
| **Direct `/mcp` 13-Tool Verification (`eval:mcp`)** | **`13 / 13` passed** (`657 ms` avg latency) |
| **Agent Average / P50 / P95 Latency** | `3,223 ms` / `3,294 ms` / `5,430 ms` |
| **Total Token Usage & Est. Cost (`40` Intents)** | `117,290` tokens (`0.95` tool calls/intent, `$0.062885` est.) |
| **Automated Vitest Suite (`pnpm test`)** | **`52 / 52` passed** (`10` `@twiggy/shared` + `42` `@twiggy/server` across 10 files) |
| **Playwright Full-Stack E2E (Non-LLM + Phase 6 Bonuses)** | **`6 / 6` passed (`59.4s`)** (`commerce-and-ui.spec.ts` + `phase6-bonuses.spec.ts`) |

---

## Security & Honest Limitations

- **Zero Credential Exposure:** `.env` files are excluded from Git; BFF cookies keep user JWTs out of client JS; React markdown escapes HTML without `dangerouslySetInnerHTML`.
- **Simulated Commerce Only:** No real money is charged and no physical couriers are dispatched (`OrderSimulator` uses timestamp transitions).
- **Declared Metadata Allergen Scope:** Allergen checks validate declared ingredient arrays in `twiggy_genie_v1`; they do not guarantee real-world kitchen cross-contamination safety.
- **Groq Free-Tier Quota:** `8,000` TPM / `200,000` daily TPD caps throttle sustained consecutive sweeps (`eval:hidden` and Phase 6 `live-groq-chat.spec.ts` re-runs require fresh quota or an optional `GEMINI_API_KEY`).
- **Headless Browser Speech Mock Note:** Headless Playwright verified Voice UI controls using mocked `window.SpeechRecognition`; audio endpoint MIME/auth/size validation ran in `voice_hinglish.test.ts`.
- **Public Cloud Deployment Pending:** Remote HTTPS `/mcp` verification awaits Phase 7 user deployment approval.

---

## Documentation Index

- **Requirements & Specs:** [prd/02_FIXED_REQUIREMENTS.md](prd/02_FIXED_REQUIREMENTS.md), [prd/03_FEATURES.md](prd/03_FEATURES.md), [prd/07_MCP_CONTRACT.md](prd/07_MCP_CONTRACT.md), [prd/15_API_CONTRACT.md](prd/15_API_CONTRACT.md), [prd/16_DEPLOYMENT_PLAN.md](prd/16_DEPLOYMENT_PLAN.md)
- **Audits & Evals:** [production_audit/01_REQUIREMENTS_AUDIT.md](production_audit/01_REQUIREMENTS_AUDIT.md), [production_audit/08_FINAL_SCORECARD.md](production_audit/08_FINAL_SCORECARD.md), [evals/FAILURE_LOG.md](evals/FAILURE_LOG.md)
- **Demo, Checklist & Learning:** [demo/DEMO_SCRIPT.md](demo/DEMO_SCRIPT.md), [demo/INTERVIEW_QUICK_REVISION.md](demo/INTERVIEW_QUICK_REVISION.md), [tracking/INTERVIEW_PREP.md](tracking/INTERVIEW_PREP.md), [SUBMISSION_CHECKLIST.md](SUBMISSION_CHECKLIST.md)
