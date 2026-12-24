# 08 — Hackathon Scorecard (Evidence-Based Self-Assessment) & Phase 5 Readiness

> [!NOTE]
> Self-assessment based strictly on observed verification evidence as of 2026-12-24 (`0` claim of judges' actual score).

| Area | Max Points | Estimated Self-Score | Verification Evidence & Remaining Gaps |
|---|---:|---:|---|
| Authentication & Data Model | 10 | 9.5 | Argon2id, `jose` HS256 JWT + DB revocation, BFF `HttpOnly` cookie proxy, normalized 17-table Prisma schema |
| Commerce API | 15 | 14.5 | Exact paise math, 120R/3000D dataset, Haversine ETA, cart versioning, atomic TX orders, timestamp simulator |
| Remote MCP Server | 20 | 19.5 | Official `@modelcontextprotocol/sdk@1.32.3` Streamable HTTP `/mcp`, `13/13` tools verified (`mcp-audit.json`), strict Zod in/out schemas (`KI-009` handled) |
| Genie AI Agent | 20 | 17.0 | Real `/mcp` consumption (`@ai-sdk/mcp`), mid-turn fallback, turn-boundary approval; Run 2 scored `80%` (32/40) under Groq 8k TPM/200k TPD limits |
| Deterministic Guardrails | 15 | 15.0 | `0` diet/allergen/budget/unauthorized/injection violations across 40 intents, `security_audit_phase5.test.ts` (6/6), 5-way race test |
| Evaluations | 10 | 9.0 | Automated Layer A + 40-intent Layer B runner + `FAILURE_LOG.md` + UI dashboard (`eval:hidden` hit Groq daily TPD cap cleanly documented) |
| Engineering Quality | 10 | 9.5 | Monorepo strict TypeScript, Prettier, Zod, Playwright E2E, structured ADRs & beginner interview docs |
| **Total Base Core** | **100** | **~94.0** | Cloud deployment (`Phase 7`) & Groq paid/higher quota or secondary `GEMINI_API_KEY` remain key levers |

---

# 09 — Deployment Readiness (Pre-Phase 7 Checklist)

- **Ready:** `apps/server` build (`dist/src/server.js`), `apps/web` production build (`next build`), `POST /api/eval/token` public contract, `/mcp` stateless HTTP transport, Neon PostgreSQL schema & seeding (`120` restaurants, `3,000` dishes).
- **Remaining Blockers for Public Cloud Submission (Phase 7):**
  1. Deploy `apps/server` to Railway/Render and set `BACKEND_API_URL` + `WEB_APP_URL` + `MCP_SERVER_URL`.
  2. Deploy `apps/web` to Vercel.
  3. Supply higher-quota Groq Dev key or optional `GEMINI_API_KEY` if high concurrent evaluation traffic is expected during judging.
  4. Verify live public `POST /api/eval/token` and remote `/mcp` via MCP Inspector against the deployed URL.
