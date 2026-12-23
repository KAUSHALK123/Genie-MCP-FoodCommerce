# 16 — Deployment Plan

## 1. Target Topology

- **Database:** Neon Serverless PostgreSQL (Free Tier: 1 GB storage, scale-to-zero).
  - `DATABASE_URL`: Neon pooled connection string (`-pooler...sslmode=require`).
  - `DIRECT_DATABASE_URL`: Neon direct endpoint for `prisma migrate deploy`.
- **Backend + Remote MCP Server (`apps/server`):** **Railway** (preferred for fast wake & \$5/mo free credit) or **Render** Web Service.
  - Exposes `/health`, `/api/*`, and `/mcp` over HTTPS.
- **Frontend (`apps/web`):** **Vercel** Hobby Tier.
  - Configured with `NEXT_PUBLIC_API_BASE_URL` pointing to the deployed Railway/Render server.

---

## 2. Deployment & Migration Sequence (Phase 7)

1. Provision Neon PostgreSQL project (`twiggy-genie-prod`); copy pooled & direct URLs.
2. Run `pnpm --filter server prisma migrate deploy` and `pnpm --filter server seed` (verify 120 restaurants + 3,000 dishes).
3. Deploy `apps/server` to Railway/Render with all required secrets (`DATABASE_URL`, `DIRECT_DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `WEB_APP_URL`, `MCP_SERVER_URL`).
4. Verify `GET https://<api-domain>/health` returns `{ status: "ok", db: "connected" }`.
5. Deploy `apps/web` to Vercel; set `WEB_APP_URL` on backend CORS allowlist to the exact Vercel production URL.
6. Verify `POST https://<api-domain>/api/eval/token` returns `{ "token": "..." }`.
7. Connect MCP Inspector from local machine to `https://<api-domain>/mcp` using that bearer token and verify `tools/list` + `search_restaurants` + `preview_order` + `place_order`.
8. Run full browser smoke test on Vercel URL (signup → Genie NL order → preview → confirm → SSE tracking).

---

## 3. Environment Variables Reference

See `.env.example` at the repository root. Never commit real `.env` files to Git.

---

## 4. Phase 2 Remote MCP Deployment Readiness

- **Single Port Binding:** `apps/server` exposes `/health`, `/ready`, `/api/*`, and `/mcp` on configurable `process.env.PORT` (`app.set("trust proxy", 1)` enabled for reverse-proxy HTTPS / rate limiting).
- **Stateless Horizontal & Restart Safety:** Because `/mcp` runs in stateless Streamable HTTP mode (`sessionIdGenerator: undefined`), Railway/Render container restarts or scale-to-zero wakes never break in-flight MCP client sessions.
- **CORS / Origin Headers:** `MCP_ALLOWED_ORIGINS` env var (optional comma-separated list) extends the `/mcp` browser allowlist without modifying code.
- **Status:** Local `/mcp` verified end-to-end; public cloud deployment and remote verification remain pending Phase 7.
