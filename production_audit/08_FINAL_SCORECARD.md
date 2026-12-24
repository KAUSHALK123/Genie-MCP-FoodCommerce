# 08 — Hackathon Scorecard (Evidence-Based Self-Assessment) & Deployment Readiness

> [!NOTE]
> Self-assessment strictly reflects locally verified evidence as of 2026-12-24. Estimated scores are **not** official judges' results, and public cloud deployment awaits explicit user approval before counting final deployment reliability points.

---

## 1. Base Score Assessment (100 Points)

| Area | Max | Est. Score | Verification Evidence | Remaining Limitations / Gaps |
|---|---:|---:|---|---|
| Authentication & Data Model | 10 | 9.5 | Argon2id, `jose` HS256 JWT + `auth_sessions` revocation, BFF `HttpOnly` cookie proxy, normalized 22-table Prisma schema | Optional email confirmation link omitted; street geocoding falls back to city centroid |
| Commerce API | 15 | 14.5 | Integer `pricePaise` math, `120R`/`3,000D` Neon dataset, Haversine ETA, cart versioning, atomic TX orders, timestamp simulator | Single-restaurant cart rule; simulated payment/delivery |
| Remote MCP Server | 20 | 19.0 | Official `@modelcontextprotocol/sdk@1.32.3` Streamable HTTP `/mcp`, `13/13` tools (`mcp-audit.json`), Zod input/output schemas | Stateless HTTP (`405` on `GET`/`DELETE`); **public cloud `/mcp` verification pending deployment approval** |
| Genie AI Agent | 20 | 17.5 | Real `/mcp` consumption (`@ai-sdk/mcp`), compact payloads, mid-turn fallback (`120b → 20b`), turn-boundary consent, multi-turn fixes | Phase 5 Run 2 scored `80%` (`32/40`) under Groq free-tier 8k TPM / 200k TPD limits |
| Deterministic Guardrails | 15 | 15.0 | `0` diet/allergen/budget/unauthorized/injection violations across `40` intents, `security_audit_phase5.test.ts` (6/6), 5-way race test | Checks declared dataset allergen metadata only (`SafetyBadgeStrip` discloses clearly) |
| Evaluations | 10 | 9.0 | Layer A (`52/52` Vitest) + Layer B `40/40` `intents.json` runner + `FAILURE_LOG.md` + interactive filter dashboard | `eval:hidden` hit Groq daily 200k TPD cap cleanly documented |
| Engineering Quality | 10 | 9.5 | Strict TypeScript, Prettier, Zod contracts, `6/6` Playwright E2E, `railway.toml`/`render.yaml`/`vercel.json`, `run.bat`, 52+ Q&As | `pnpm audit --prod` shows 2 transitive advisories in `@prisma/client>prisma` (`effect`, unused `mysql2`) |
| **Total Base Core** | **100** | **~94.0** | Strong local completion; final `~4–6` pt polish depends on live cloud deployment & Groq quota headroom | Pending user approval to publish repo & deploy to Vercel + Railway/Render |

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

# 09 — Deployment Readiness Report (Phase 7 Pre-Approval Checkpoint)

- **Neon PostgreSQL:** `3` migrations deployed; `120` restaurants, `3,000` dishes, `6` cities verified on `main`; `TEST_DATABASE_URL` strictly isolated.
- **Backend (`apps/server`):** `render.yaml` & `railway.toml` configured with frozen build, Prisma generate + migrate deploy, `/ready` healthcheck, `X-Accel-Buffering: no` on all 3 SSE endpoints, stateless `/mcp`, and `PORT` binding.
- **Frontend (`apps/web`):** `apps/web/vercel.json`, `maxDuration = 120` + `force-dynamic` on `/api/backend/[...path]`, dynamic `NEXT_PUBLIC_API_BASE_URL` snippets on `/mcp-docs`, zero client-side secrets.
- **Git Hygiene:** Zero `.env` files, secrets, or `node_modules` tracked in `main` or Git history.
- **Status:** **READY FOR DEPLOYMENT** (awaiting user approval before pushing to GitHub, creating cloud services, or running external public smoke tests).
