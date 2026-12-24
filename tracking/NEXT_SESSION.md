# Next Session Handover — Starting Phase 7 (Deployment & Final Submission Audit)

**Current Status:** Phases 0–6 (**Commerce Backend, Remote `/mcp`, Genie Agent, Warm Kitchen Editorial Web UI, Security Audit + 40-Intent Evals, and Bonus Features**) are **COMPLETE & VERIFIED**.  
**Next Phase:** **Phase 7 — Production Cloud Deployment & Final Submission Audit**  
**MANDATORY PREREQUISITE (`AGENTS.md`):** Obtain explicit user approval before starting Phase 7, creating/configuring external remote Git/cloud targets, or running production smoke tests.

---

## Mandatory Boot Reading for Phase 7
1. `AGENTS.md`
2. `prd/02_FIXED_REQUIREMENTS.md` (`REQ-M1..M6` + `POST /api/eval/token` public contract)
3. `prd/14_ACCEPTANCE_CRITERIA.md`
4. `tracking/PROGRESS.md`, `tracking/DECISIONS.md`, `tracking/KNOWN_ISSUES.md`

---

## Phase 7 Scope & Checklist
1. **Deploy Backend (`apps/server` → Railway or Render):**
   - Set production Neon `DATABASE_URL` & `DIRECT_DATABASE_URL`, `JWT_SECRET`, `GROQ_API_KEY`, `LLM_PROVIDER=groq`, `WEB_APP_URL` (Vercel origin), and `ALLOWED_MCP_ORIGINS`.
   - Apply Prisma production migrations (`pnpm db:migrate:deploy`) and verify 120 restaurants + 3,000 dishes (`pnpm db:seed`).
2. **Deploy Frontend (`apps/web` → Vercel):**
   - Point `BACKEND_API_URL` and `NEXT_PUBLIC_API_BASE_URL` to the live backend URL.
3. **External Smoke Audit:**
   - Run external `POST /api/eval/token` → `POST /mcp` (`initialize`, `tools/list`, read + guarded order flow) from local client against the public URL.
   - Verify live web app (`/`, `/chat`, `/groups`, `/mcp-docs`) works cleanly in browser against deployed backend.
   - Update root `README.md` with public URLs, evaluator curl snippet, and final verified status before submission (`Saturday, December 26, 2026`).
