# Twiggy Genie — Hackathon Submission Checklist

**Deadline:** Saturday, December 26, 2026  
**Last Verified:** 2026-12-24 (Pre-Deployment Checkpoint)  
**Rule:** Items requiring external GitHub push, cloud deployment, or live production checks remain **`PENDING`** until explicit user approval is granted.

---

| # | Requirement | Evidence / Location | Status |
|---|---|---|---|
| 1 | Public GitHub repository (`twiggy-genie`, created post-unlock) | Local repo verified clean (`main`, zero secrets in history/tracked files); awaiting approval to create & `git push` | **PENDING** (Awaiting Approval) |
| 2 | Live publicly accessible Frontend URL (Vercel) | `apps/web/vercel.json`, `next.config.ts`, `maxDuration = 120` ready; awaiting deploy approval | **PENDING** (Awaiting Approval) |
| 3 | Live publicly accessible Backend URL (Railway / Render) | `railway.toml`, `render.yaml`, `/health`, `/ready` ready; awaiting deploy approval | **PENDING** (Awaiting Approval) |
| 4 | Live Public Remote MCP Endpoint (`https://<backend>/mcp`) | Local `/mcp` verified (`13/13` tools + Inspector CLI + `mcp.test.ts` 5/5); public URL verification awaits deploy | **PENDING** (Awaiting Approval) |
| 5 | Official Evaluator Endpoint (`POST /api/eval/token`) | Local verified (`auth_eval.test.ts`, `smoke.phase2.ts`, `/api/demo-eval-login`); public verification awaits deploy | **PENDING** (Awaiting Approval) |
| 6 | Neon PostgreSQL Production DB Migrated & Seeded | Main branch migrated (`3` migrations) & verified (`120` restaurants, `3,000` dishes, `6` cities) | **COMPLETE** |
| 7 | `M1..M5` Mandatory Requirements & Guardrails Verified | `52/52` Vitest tests (`10` shared + `42` server) + `0` safety violations across `40` intents | **COMPLETE** |
| 8 | `M6` Reproducible Evaluation (`>= 25` intents, metrics published) | `40/40` executed (`32/40` = `80%`, `0` violations, `evals/results/*`, `evals/FAILURE_LOG.md`, `README.md`) | **COMPLETE** |
| 9 | Phase 4 & Phase 6 Full-Stack Browser Verification (Local) | `6/6` Playwright E2E tests passed (`commerce-and-ui` + `phase6-bonuses`) + `10` screenshots (`01..10_*.png`) | **COMPLETE** |
| 10 | Post-Deployment Public Playwright + Public MCP Smoke Audit | Will execute immediately against live Vercel & Railway/Render URLs after deployment approval | **PENDING** (Awaiting Approval) |
| 11 | Professional `README.md` + Mermaid Architecture + Setup | Updated with Mermaid diagram, `10` screenshots, MCP configs (Cursor/Claude/Inspector), setup & `run.bat` | **COMPLETE** (Live URLs marked pending) |
| 12 | Mandatory Walkthroughs (`demo/INTERVIEW_QUICK_REVISION.md`) | Covers confirmation IDs, ask vs. act, `FAIL-02` fix, plus 52 Q&As | **COMPLETE** |
| 13 | Demo Script (`demo/DEMO_SCRIPT.md`) & Video Recording | Script complete (`demo/DEMO_SCRIPT.md`); video recording to be captured by user after deploy | **PENDING** (Script Ready) |
| 14 | Final Hackathon Entry Submission Form | Do not submit without explicit user approval | **PENDING** (User Action) |
