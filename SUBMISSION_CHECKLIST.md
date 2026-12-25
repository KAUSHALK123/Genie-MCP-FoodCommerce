# Twiggy Genie — Hackathon Submission Checklist

**Deadline:** Saturday, December 26, 2026  
**Last Verified:** 2026-12-25 (Post-Deployment Live Audit)

---

| # | Requirement | Evidence / Location | Status |
|---|---|---|---|
| 1 | Public GitHub repository (`Genie-MCP-FoodCommerce`) | Clean repo pushed to `https://github.com/KAUSHALK123/Genie-MCP-FoodCommerce` (`main`, zero secrets) | **COMPLETE** |
| 2 | Live publicly accessible Frontend URL (Vercel) | `https://twiggy-genie-plum-eta.vercel.app` (`ssoProtection: off`, HTTP 200 verified) | **COMPLETE** |
| 3 | Live publicly accessible Backend URL (Railway) | `https://twiggy-server-production.up.railway.app` (`/ready` returned `db: "connected"`) | **COMPLETE** |
| 4 | Live Public Remote MCP Endpoint (`https://.../mcp`) | `https://twiggy-server-production.up.railway.app/mcp` (`14/14` external SDK verification passed) | **COMPLETE** |
| 5 | Official Evaluator Endpoint (`POST /api/eval/token`) | `POST https://twiggy-server-production.up.railway.app/api/eval/token` (200 valid / 400 invalid / isolated users) | **COMPLETE** |
| 6 | Neon PostgreSQL Production DB Migrated & Seeded | Main branch migrated (`3` migrations) & verified (`120` restaurants, `3,000` dishes, `6` cities) | **COMPLETE** |
| 7 | `M1..M5` Mandatory Requirements & Guardrails Verified | `52/52` Vitest tests (`10` shared + `42` server) + `0` safety violations across `40` intents | **COMPLETE** |
| 8 | `M6` Reproducible Evaluation (`>= 25` intents, metrics published) | `40/40` executed (`32/40` = `80%`, `0` violations, `evals/results/*`, `evals/FAILURE_LOG.md`, `README.md`) | **COMPLETE** |
| 9 | Local Full-Stack Playwright Verification | `6/6` Playwright E2E tests passed (`commerce-and-ui` + `phase6-bonuses`) + `01..10_*.png` | **COMPLETE** |
| 10 | Post-Deployment Public Playwright + Public MCP Smoke Audit | Passed against live Vercel + Railway URLs + captured `prod_01..07_*.png` (including live Groq checkout, Playground, 2-browser Group SSE, and SSE order tracker) | **COMPLETE** |
| 11 | Professional `README.md` + Mermaid Architecture + Setup | Updated with verified live URLs, screenshots, Mermaid diagram, Cursor/Claude/Inspector configs & `run.bat` | **COMPLETE** |
| 12 | Mandatory Walkthroughs (`demo/INTERVIEW_QUICK_REVISION.md`) | Covers confirmation IDs, ask vs. act, `FAIL-02` fix, plus 52+ Q&As | **COMPLETE** |
| 13 | Demo Script (`demo/DEMO_SCRIPT.md`) & Video Recording | Script ready (`demo/DEMO_SCRIPT.md`); video recording to be captured by user | **PENDING** (User Video Capture) |
| 14 | Final Hackathon Entry Submission Form | Submit live links (`https://twiggy-genie-plum-eta.vercel.app`, `https://twiggy-server-production.up.railway.app/mcp`, GitHub URL) manually when ready | **PENDING** (User Action) |
