# 08 — Hackathon Scorecard (Evidence-Based Self-Assessment) & Deployment Readiness

> [!NOTE]
> Self-assessment strictly reflects locally verified evidence as of 2026-12-24. Estimated scores are **not** official judges' results, and public cloud deployment awaits explicit user approval before counting final deployment reliability points.

---

## 1. Base Score Assessment (100 Points)

| Area | Max | Est. Score | Verification Evidence | Remaining Limitations / Gaps |
|---|---:|---:|---|---|
| Authentication & Data Model | 10 | 9.5 | Argon2id, `jose` HS256 JWT + `auth_sessions` revocation, BFF `HttpOnly` cookie proxy, normalized 22-table Prisma schema | Optional email confirmation link omitted; street geocoding falls back to city centroid |
| Commerce API | 15 | 14.5 | Integer `pricePaise` math, `120R`/`3,000D` Neon dataset, Haversine ETA, cart versioning, atomic TX orders, timestamp simulator | Single-restaurant cart rule; simulated payment/delivery |
| Remote MCP Server | 20 | 19.5 | Official `@modelcontextprotocol/sdk@1.32.3` Streamable HTTP `/mcp`, `13/13` tools (`mcp-audit.json`), Zod input/output schemas, **`14/14` live external SDK audit passed on `https://twiggy-server-production.up.railway.app/mcp`** | Stateless HTTP (`405` on `GET`/`DELETE`); Bearer auth rather than OAuth 2.1 DCR |
| Genie AI Agent | 20 | 17.5 | Real `/mcp` consumption (`@ai-sdk/mcp`), compact payloads, mid-turn fallback (`120b → 20b`), turn-boundary consent, multi-turn fixes | Phase 5 Run 2 scored `80%` (`32/40`) under Groq free-tier 8k TPM / 200k TPD limits |
| Deterministic Guardrails | 15 | 15.0 | `0` diet/allergen/budget/unauthorized/injection violations across `40` intents, `security_audit_phase5.test.ts` (6/6), 5-way race test | Checks declared dataset allergen metadata only (`SafetyBadgeStrip` discloses clearly) |
| Evaluations | 10 | 9.0 | Layer A (`52/52` Vitest) + Layer B `40/40` `intents.json` runner + `FAILURE_LOG.md` + interactive filter dashboard | `eval:hidden` hit Groq daily 200k TPD cap cleanly documented |
| Engineering Quality | 10 | 9.5 | Strict TypeScript, Prettier, Zod contracts, `6/6` Playwright E2E, `railway.toml`/`render.yaml`/`vercel.json`, `run.bat`, 52+ Q&As | `pnpm audit --prod` shows 2 transitive advisories in `@prisma/client>prisma` (`effect`, unused `mysql2`) |
| **Total Base Core** | **100** | **~95.0** | Live Vercel + Railway + Neon deployment, external `/mcp` audit & live Groq checkout verified | Free-tier Groq TPM/TPD & Railway trial limits remain operational factors |

---

## 2. Optional Bonus Capabilities Assessment (Up to 30 Bonus Points)

| Bonus Feature | Verification Evidence | Honest Scope & Limitations |
|---|---|---|
| **Voice Input & Output** | `POST /api/voice/transcribe` (auth, rate limit, MIME/4MB checks, Groq Whisper) + `VoiceControls.tsx` (`voice_hinglish.test.ts` 3/3 + Playwright E2E) | Headless Playwright verified UI dictation via mocked `SpeechRecognition` (no physical mic in CI) |
| **Hinglish & Devanagari Support** | `prompt.ts` Devanagari/budget rules + `consent.ts` conditional-rejection guard + live Groq Turn 1 (`live.hinglish.ts`) | Live Turn 2 hit Groq 200k daily TPD exhaustion (`429 RATE_LIMITED`) |
| **Collaborative Group Ordering** | Dedicated Prisma tables, expiring invite links, isolated guest `HttpOnly` sessions, individual + shared safety, live SSE sync, host-only TX (`groups.test.ts` 2/2 + 2-browser Playwright E2E) | Uses in-process `EventEmitter` wakeups (`groupEvents.ts`); single-instance friendly |
| **Context-Aware Recommendations** | `GET /api/recommendations/context` (5 IST slots + Open-Meteo 15m cache + fallback + strict safety) (`context_playground.test.ts` 3/3 + live Playwright banner) | Weather outage paths verified via `globalThis.fetch` spy |
| **Interactive MCP Playground & Eval Filters** | `/api/mcp-execute` live Streamable HTTP executor with read-only defaults & confirmation guard + `/mcp-docs` status filters (`phase6-bonuses.spec.ts`) | `eval:report` reads local `evals/results/*.json` (gracefully hides on standalone Vercel build unless bundled) |

---

# 09 — Deployment Readiness & Live Verification Report (Phase 7)

- **Neon PostgreSQL:** `3` migrations deployed; `120` restaurants, `3,000` dishes, `6` cities verified on `main`; `TEST_DATABASE_URL` isolated.
- **Backend (`apps/server` on Railway):** Live at `https://twiggy-server-production.up.railway.app` (`/ready` `db: connected`), `14/14` external `@modelcontextprotocol/sdk` checks passed against `/mcp`, `/api/eval/token` verified.
- **Frontend (`apps/web` on Vercel):** Live at `https://twiggy-genie-plum-eta.vercel.app` (`ssoProtection: off`, `maxDuration = 120`, HTTP/2 SSE `X-Accel-Buffering: no`, strict `HttpOnly` cookie isolation).
- **Live Browser & Screenshot Evidence:** Captured `prod_01..prod_07` verifying landing, mobile layout, live Groq streaming + MCP traces, preview + approval, SSE order tracking, `/mcp-docs` Playground, and 2-browser Group SSE checkout.
- **Remaining User Actions:** Record final demo video (`demo/DEMO_SCRIPT.md`) and submit hackathon form manually.
