# 04 — Technology Stack & Verification

**Research Date:** 2026-12-22  
Every version below was checked directly against the npm registry (`npm view`) or official documentation during Phase 0. Items requiring runtime verification during implementation are explicitly noted.

---

## 1. Verified Stack Summary

| Layer | Technology | Verified Version (2026-12-22) | Alternatives Considered | Decision & Reasoning |
|---|---|---|---|---|
| **Runtime & Monorepo** | Node.js LTS + `pnpm` workspaces | Node `v22.14.0`, pnpm `11.10.0` (installed locally) | npm workspaces, Turborepo | `pnpm` is already installed (`11.10.0`), fast on Windows, strict workspace isolation. No Turborepo overhead needed for 3 packages. |
| **Language** | TypeScript | `5.x` | JavaScript | End-to-end static typing shared across `packages/shared`, `apps/server`, and `apps/web`. |
| **Frontend Framework** | Next.js + React | `next@16.5.3` | Vite + React SPA | App Router, SSR landing/SEO, seamless deployment on Vercel, standard React ecosystem. |
| **Styling & UI** | Tailwind CSS + shadcn/ui + Framer Motion | `framer-motion` / `motion` (verify current `motion` vs `framer-motion` package in Phase 4) | Chakra UI, MUI | Fast, clean, accessible primitives with full visual customization after design approval. |
| **Backend API** | Express.js | `express@5.3.0` | Fastify, Hono | First-class examples in official MCP SDK (`StreamableHTTPServerTransport`); Express 5 natively handles rejected async route promises. |
| **Validation** | Zod | `zod@4.6.7` | Valibot, Joi | Single schema language shared between REST validation, MCP `inputSchema`/`outputSchema`, and AI SDK tool schemas. *(Verify Zod v4 peer compat with MCP SDK in Phase 2; fallback to Zod v3.24+ if MCP SDK peers require v3.)* |
| **Database & ORM** | PostgreSQL (Neon) + Prisma ORM | `prisma@7.10.1` (stable v7; `8.0.0-rc.45` in RC) | Drizzle ORM, raw `pg` | Select **Prisma 7 stable (`7.10.1`)** over v8 RC for stability; clean migrations, interactive transactions, strong TypeScript types. |
| **MCP Server & Tools** | Official MCP TypeScript SDK + MCP Inspector | `@modelcontextprotocol/sdk@1.32.3` (v1) / `@modelcontextprotocol/server@2.6.0` (v2), `@modelcontextprotocol/inspector@2.20.0` | Custom JSON-RPC | Official SDK required by M3. Verify v1 vs v2 interoperability with `@ai-sdk/mcp@2.0.121` in Phase 2 (`ADR-002`). |
| **Agent Orchestration** | Vercel AI SDK + MCP Client | `ai@7.1.17`, `@ai-sdk/mcp@2.0.121` | LangChain JS, custom loop | Native tool calling, streaming, structured output, and built-in `createMCPClient` for Streamable HTTP. |
| **LLM Providers** | Google Gemini (Primary) + Groq (Fallback) | `@ai-sdk/google@4.0.148`, `@ai-sdk/groq@4.0.101` | OpenAI, Anthropic | Gemini Flash offers a $0 AI Studio free tier + strong tool calling; Groq provides fast open-weight fallback (`openai/gpt-oss-120b`). |
| **Security & Auth** | Argon2id + Signed JWT (`jose`) | `argon2@0.45.3`, `jose@5.x/6.x` | `bcryptjs`, `jsonwebtoken` | Argon2id is OWASP's top password hash; `jose` is standard, zero-native-dep JWT signing/verification. |
| **Testing** | Vitest + Supertest + Playwright | `vitest@5.1.2` | Jest | Fast TypeScript-native unit/integration tests + real browser E2E tests. |
| **Deployment** | Vercel (Web) + Railway/Render (Server) + Neon (DB) | Verified free/hobby tiers | Fly.io, AWS ECS | Zero-cost/low-cost student deployment; Neon does not auto-delete DB after 30 days (unlike Render free PG). |

---

## 2. Compatibility Risks & Contingency Notes

1. **Zod v4 vs MCP SDK / AI SDK Peer Dependencies:**
   - `zod@4.6.7` is latest, while some packages in the MCP / AI SDK ecosystem may still expect `zod@^3.24` or `zod/v4` subpaths.
   - **Action in Phase 1/2:** Check `pnpm` peer warnings at install time; if `@modelcontextprotocol/sdk` or `@ai-sdk/mcp` requires Zod v3, pin `zod@^3.24` consistently across the monorepo (recorded in `DECISIONS.md`).
2. **Gemini & Groq Exact Model IDs (Unverified Live Quotas):**
   - Specific free-tier RPM/RPD limits depend on the developer's active AI Studio / Groq account tier. Model IDs must be stored in `.env` (`LLM_MODEL`, `FALLBACK_LLM_MODEL`) and verified with a live smoke call at the start of Phase 3.
3. **Cold Starts on Render vs Railway:**
   - Render Free spins down after 15 min inbound inactivity (30–60s cold start), which could time out external MCP evaluators. Prefer **Railway** (fast wake, \$5/mo free credit) or keep-alive `/health` monitoring during grading.
4. **Windows Native Build (`argon2`):**
   - If `argon2@0.45.3` lacks a prebuilt binary or hits Python/MSVC errors on Windows, swap cleanly to `@node-rs/argon2` (zero C++ build toolchain) behind the same `hashPassword`/`verifyPassword` interface.

---

## 3. Pending User Approvals

- **Frontend Visual Identity:** Exact color palette, font pairing, branding, and animation style are **NOT finalized** in Phase 0 and require explicit user approval before Phase 4 UI implementation.
- **Hosting Account Choice:** User to confirm Railway vs Render for `apps/server` before Phase 7 deployment.
