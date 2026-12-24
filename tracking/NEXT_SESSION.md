# Next Session Handover — Executing Approved Public Deployment & Post-Deploy Verification

**Current Status:** All local Phase 7 code hardening, deployment manifests (`railway.toml`, `render.yaml`, `apps/web/vercel.json`), `README.md`, `demo/DEMO_SCRIPT.md`, `demo/INTERVIEW_QUICK_REVISION.md`, and `SUBMISSION_CHECKLIST.md` are **COMPLETE & VERIFIED**.  
**Blocker / Gate:** Awaiting user approval for external GitHub publication, cloud deployment (Railway/Render + Vercel), and live post-deploy verification.

---

## Execution Plan Once User Approves Deployment
1. Push repository to the user's new public GitHub repository (`twiggy-genie`).
2. Deploy `apps/server` to Railway (or Render) with production Neon credentials, `JWT_SECRET`, `GROQ_API_KEY`, `WEB_APP_URL`, and `MCP_ALLOWED_ORIGINS`.
3. Verify `GET https://<backend>/ready`, `POST https://<backend>/api/eval/token`, and external official MCP client (`mcp.test` / Inspector) against `https://<backend>/mcp`.
4. Deploy `apps/web` to Vercel (`Root Directory = apps/web`, `BACKEND_API_URL`, `NEXT_PUBLIC_API_BASE_URL`).
5. Update `WEB_APP_URL` CORS allowlist to the final Vercel origin and execute Playwright + MCP smoke tests against the live public URLs (capturing real deployed screenshots).
6. Update `README.md` live links & `SUBMISSION_CHECKLIST.md` with verified public evidence before final submission on Saturday, Dec 26, 2026.
