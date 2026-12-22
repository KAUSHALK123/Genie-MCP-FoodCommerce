# Deployment & Hosting Research — Twiggy Genie

**Research Date:** 2026-12-22  
**Goal:** Deploy a genuinely functional, publicly reachable Next.js frontend, Commerce API + Remote MCP Server (`/mcp`), and PostgreSQL database on free/low-cost tiers with reliable streaming & SSE.

---

## 1. Component Hosting Matrix

| Component | Recommended Host | Verified Free-Tier Limits (2026) | Key Gotchas & Mitigations |
|---|---|---|---|
| **Frontend (`apps/web`)** | **Vercel** | Free Hobby tier for personal/student projects; automatic GitHub previews, edge CDN, Next.js 16 native support | Serverless function execution timeout on Hobby tier (typically 10s–60s depending on config/streaming); **streaming responses (`streamText`) keep connection alive**, OR host AI chat orchestration on the Backend service (`apps/server`) so Vercel serves fast UI + proxies SSE cleanly! |
| **Backend + Remote MCP (`apps/server`)** | **Render** or **Railway** | **Render:** 750 free instance hrs/mo; spins down after **15 min** of no inbound traffic (30–60s cold start). **Railway:** Free plan gives **$5/mo** resource credits after 30-day trial; sleeps after **5–10 min** of no outbound traffic (wakes fast). | **Critical:** Both sleep on inactivity. If judges test `/mcp` cold on Render, first request takes 30–60s (may timeout an MCP client!). **Mitigation:** Prefer **Railway** (faster wake, $5/mo free credit easily covers 1 small Node service + low traffic) OR keep-alive `/health` ping during evaluation window if using Render. |
| **PostgreSQL Database** | **Neon** | **1 GB storage** per project, ~100 CU-hours/mo, **never permanently expires** (unlike Render Free Postgres which expires after 30 days!). Scales to zero after 5 min idle (0.5–2s wake). | Use Neon **pooled connection string** (`-pooler`) for `DATABASE_URL` and **direct connection string** for `DIRECT_DATABASE_URL` (Prisma migrations). Periodically prune expired `eval` users/logs to stay well under 1 GB (our 120 restaurants + 3,000 dishes is < 5 MB). |

---

## 2. Single Deployable Backend vs Split Services

- **Question:** Should the Commerce REST API, Genie Agent chat endpoint, and Remote MCP Server (`/mcp`) run in one Express Node.js process (`apps/server`) or separate services?
- **Decision (ADR-001):** Run **Commerce REST API + Remote MCP Server (`/mcp`) + Genie Agent Orchestrator** in **one deployable Express service (`apps/server`)** with strictly separated internal modules (`modules/auth`, `modules/commerce`, `modules/mcp`, `modules/agent`, `modules/eval`).
- **Why this is ideal for the 4-day deadline (Dec 22 → Dec 26):**
  1. Single Railway/Render service = stays inside free-tier limits (only 1 backend container to keep warm and monitor).
  2. Genie Agent STILL calls the **real `/mcp` HTTP endpoint over Streamable HTTP** (`MCP_SERVER_URL`, e.g., `https://api.../mcp` or `http://127.0.0.1:${PORT}/mcp` via HTTP loopback with real bearer token + real MCP SDK transport)—zero cheating, 100% real MCP protocol execution!
  3. Zero inter-service CORS/TLS latency spikes or multi-repo deployment headaches.
  4. Avoids Vercel Hobby function timeout issues for long multi-step agent + MCP streams by streaming directly from `apps/server` (or proxying cleanly).

---

## 3. Windows Local Development & Monorepo Notes

- **Verified Environment:** Windows 11/10 (`Build 26100`), PowerShell 5.1, Node `v22.14.0`, pnpm `11.10.0`, Git `2.49.0`.
- **Monorepo Tool:** `pnpm` workspaces (`pnpm-workspace.yaml`) with `apps/web`, `apps/server`, and `packages/shared`.
- **Windows Gotchas to Avoid:**
  - Never rely on `NODE_ENV=production` Unix inline syntax (`VAR=val cmd`) in `package.json` scripts; use `cross-env` or Node scripts.
  - Ensure native deps (`argon2`, Prisma engines) resolve cleanly on `win32-x64` AND `linux-x64` (Railway/Render Docker/Nixpacks).
  - Always test SSE and Streamable HTTP locally against `http://localhost:4000/mcp` before deploying.
