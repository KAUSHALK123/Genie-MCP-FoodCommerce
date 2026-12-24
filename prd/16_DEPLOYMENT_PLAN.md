# 16 — Production Deployment Plan & Environment Matrix

**Updated:** 2026-12-24 (Phase 7 Preparation)

---

## 1. Verified Hosting Architecture & Current Tier Limits

| Component | Provider | Current Free / Trial Tier Limits | Cold-Start & Streaming Behavior | Cost & Risk Notes |
|---|---|---|---|---|
| **Database** | **Neon PostgreSQL** (`floral-silence-37639381`, already linked) | Free tier: `1 GB` storage per project, ~100 CU-hours/mo, scales to zero after ~5 min idle (`~0.5–2s` wake) | Supports separate `-pooler` runtime URL and direct migration URL | Already active & seeded (`120` restaurants, `3,000` dishes); dev and `TEST_DATABASE_URL` live on isolated Neon branches |
| **Backend + Remote MCP (`apps/server`)** | **Railway** *(Primary Recommendation)* or **Render** *(Zero-Card Fallback)* | **Railway Free/Trial:** $5 resource credit trial then `$1–$5/mo` free plan (`1 vCPU / 0.5 GB RAM` per service); usage-based metering sleeps when idle.<br>**Render Free:** `$0/mo` no card, `750 hrs/mo`, `512 MB RAM`, `5 GB` bandwidth | **Railway:** Fast container wake on request, native HTTP/2 & unbuffered SSE (`X-Accel-Buffering: no` applied).<br>**Render:** Spins down after **15 min** idle with **~30–60s cold start** (can cause MCP client/inspector first-request timeout!) | Never introduce paid upgrades without explicit user approval. Use **Railway** for faster MCP judge response, or **Render Free** paired with `/ready` warm-up before judging |
| **Frontend (`apps/web`)** | **Vercel** | Hobby tier (`$0/mo`, non-commercial personal/hackathon): Node.js Fluid Compute **up to `300s`** duration | `apps/web/src/app/api/backend/[...path]/route.ts` explicitly sets `maxDuration = 120` and `dynamic = "force-dynamic"` to proxy SSE without buffering | Root Directory in Vercel must be set to **`apps/web`** so `next.config.ts` transpiles `@twiggy/shared` cleanly |

---

## 2. Architecture Topology

```text
User Browser ──HTTPS──▶ Vercel (`apps/web` Next.js 16)
                            │ (Same-origin BFF Proxy + HttpOnly `twiggy_session` cookie)
                            ▼
                      Railway / Render (`apps/server` Express 5 + Streamable HTTP `/mcp`)
                            ├──▶ Groq LLM API (`openai/gpt-oss-120b` → `20b` fallback + Whisper)
                            ├──▶ Open-Meteo Forecast API (cached 15 min, 3s timeout, graceful fallback)
                            └──▶ Neon Serverless PostgreSQL (`DATABASE_URL` pooled)

External MCP Clients (Cursor / Claude via mcp-remote / MCP Inspector / Judge Runner)
    ──POST /api/eval/token──▶ Mints isolated user & Bearer JWT
    ──POST /mcp (Bearer)────▶ Exact same Express `/mcp` server & deterministic guardrails
```

---

## 3. Complete Environment Variable Matrix

Every variable below matches `apps/server/src/config/env.ts`, `apps/web/src/lib/backendUrl.ts`, and `apps/web/src/app/mcp-docs/page.tsx`. Server secrets must **never** use a `NEXT_PUBLIC_` prefix.

| Variable | Service | Req / Opt | Purpose | Dev Format | Prod Format | Sensitivity |
|---|---|---|---|---|---|---|
| `NODE_ENV` | Both | Required | Runtime mode & strict prod cookie `secure` flag | `development` / `test` | `production` | Public |
| `PORT` | Backend | Required | Listening HTTP port | `4000` | Assigned by host (e.g. `8080`/`10000`) | Public |
| `DATABASE_URL` | Backend | Required | Pooled Neon runtime URL (`-pooler`) | `postgresql://...@...-pooler...neon.tech/neondb?sslmode=require` | Same (`main` branch pooled) | **Secret** |
| `DIRECT_DATABASE_URL` | Backend | Recommended | Non-pooled Neon URL for Prisma migrations | `postgresql://...@ep-...neon.tech/neondb?sslmode=require` | Same (`main` branch direct) | **Secret** |
| `TEST_DATABASE_URL` | Backend (Test only) | Test-Required | Isolated Neon test branch pooled URL | Distinct Neon test branch URL | Omit on production server! | **Secret** |
| `TEST_DIRECT_DATABASE_URL` | Backend (Test only) | Test-Optional | Isolated Neon test branch direct URL | Distinct Neon test branch URL | Omit on production server! | **Secret** |
| `JWT_SECRET` | Backend | Required | HS256 signing secret (`>= 32` chars) | 64-char random hex | Unique rotated 64-char random hex | **Secret** |
| `GROQ_API_KEY` | Backend | Required for live AI | Primary Groq LLM + Whisper STT key | `gsk_...` | `gsk_...` | **Secret** |
| `LLM_PROVIDER` | Backend | Optional | Primary AI SDK provider (`groq` / `google`) | `groq` | `groq` | Public |
| `LLM_MODEL` | Backend | Optional | Primary reasoning model ID | `openai/gpt-oss-120b` | `openai/gpt-oss-120b` | Public |
| `FALLBACK_LLM_PROVIDER` | Backend | Optional | Secondary provider (`groq` / `google` / `none`) | `groq` | `groq` | Public |
| `FALLBACK_LLM_MODEL` | Backend | Optional | Mid-turn TPM fallback model ID | `openai/gpt-oss-20b` | `openai/gpt-oss-20b` | Public |
| `GEMINI_API_KEY` | Backend | Optional | Secondary Google AI Studio key | Empty or `AIza...` | Empty or `AIza...` | **Secret** |
| `MCP_SERVER_URL` | Backend | Optional | Override `/mcp` HTTP URL (`server.ts` defaults to `127.0.0.1:${PORT}/mcp`) | `http://localhost:4000/mcp` | `https://<api-domain>/mcp` or omit for loopback | Public |
| `API_BASE_URL` | Backend / Web | Optional | Canonical API origin fallback | `http://localhost:4000` | `https://<api-domain>` | Public |
| `BACKEND_API_URL` | Frontend | **Required (Prod)** | Server-side Next.js BFF target for `/api/backend/*`, `/api/demo-eval-login`, `/api/mcp-*` | `http://localhost:4000` | `https://<api-domain>` | Public |
| `NEXT_PUBLIC_API_BASE_URL` | Frontend | Optional | Public backend URL shown on `/mcp-docs` client setup snippets | `http://localhost:4000` | `https://<api-domain>` | Public |
| `WEB_APP_URL` | Backend | Required | Trusted browser origin(s) for CORS & `/mcp` Origin check | `http://localhost:3000` | `https://<vercel-domain>` | Public |
| `MCP_ALLOWED_ORIGINS` | Backend | Optional | Extra comma-separated browser origins allowed on `/mcp` | `http://localhost:6274,https://inspector.modelcontextprotocol.io` | `https://inspector.modelcontextprotocol.io` | Public |
| `CONFIRMATION_TTL_SECONDS` | Backend | Optional | Single-use preview confirmation TTL | `300` | `300` | Public |
| `HIGH_VALUE_THRESHOLD_PAISE` | Backend | Optional | Threshold requiring 2-stage confirmation (`₹2,000`) | `200000` | `200000` | Public |
| `AGENT_MAX_STEPS` | Backend | Optional | Max tool/LLM steps per chat turn | `8` | `8` | Public |
| `AGENT_TIMEOUT_MS` | Backend | Optional | Max turn timeout in milliseconds | `25000` | `25000` | Public |
| `AGENT_MAX_OUTPUT_TOKENS` | Backend | Optional | Max assistant output tokens per LLM step | `1024` | `1024` | Public |
| `SIM_TIME_SCALE` | Backend | Optional | Order simulator speed (`1` = real-time minutes) | `1` (`60` in E2E) | `1` | Public |

---

## 4. Production Database Safety, Migration & Recovery Rules

1. **Zero Destructive Commands:** Never run `prisma migrate reset`, `prisma db push --force-reset`, or `TRUNCATE` on production Neon `main`.
2. **Pre-Migration Backup:** Create a named Neon branch snapshot (`neon branches create --name backup-pre-deploy`) via the Neon Console or CLI before applying schema changes.
3. **Production Deployment Command Sequence:**
   - Migrations apply safely via `pnpm --filter @twiggy/server db:migrate:deploy` (`render.yaml` / `railway.toml` execute this before boot).
   - Seeding (`pnpm --filter @twiggy/server db:seed`) uses idempotent `jsonb_to_recordset ... ON CONFLICT (id) DO UPDATE`, preserving existing users/orders and guaranteeing `120` restaurants + `3,000` dishes + `6` cities.
4. **Recovery Procedure:** If an unexpected migration failure occurs, point Neon back to the pre-migration branch or restore point-in-time via Neon Instant Restore (7-day Free retention history).
