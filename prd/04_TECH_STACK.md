# 04 — Technology Stack & Verification

**Research Date:** 2026-12-22  
Every version below was checked directly against the npm registry (`npm view`) or official documentation during Phase 0. Items requiring runtime verification during implementation are explicitly noted.

---

## 1. Verified Stack Summary

| Layer | Technology | Verified Version (2026-12-22) | Alternatives Considered | Decision & Reasoning |
|---|---|---|---|---|
| **Runtime & Monorepo** | Node.js LTS + `pnpm` workspaces | Node `v22.14.0`, pnpm `11.10.0` (installed locally) | npm workspaces, Turborepo | `pnpm` is already installed (`11.10.0`), fast on Windows, strict workspace isolation. No Turborepo overhead needed for 3 packages. |
| **Language** | TypeScript | `5.x` | JavaScript | End-to-end static typing shared across `packages/shared`, `apps/server`, and `apps/web`. |
| **Frontend Framework** | Next.js + React | `next@^16.1.1` (`16.5.3` resolved), `react@^19.0.0` (verified Phase 4) | Vite + React SPA | App Router, server BFF cookie proxy routes (`/api/backend/[...path]`), seamless deployment on Vercel. |
| **Styling & UI** | Tailwind CSS v4 + Framer Motion + Lucide | `tailwindcss@^4.1.4`, `framer-motion@^12.6.2`, `lucide-react@^0.487.0` (verified Phase 4) | Chakra UI, MUI | Utility-first styling, liquid-glass design tokens, accessible primitives, restraint-focused motion. |
| **Backend API** | Express.js | `express@5.3.0` | Fastify, Hono | First-class examples in official MCP SDK (`StreamableHTTPServerTransport`); Express 5 natively handles rejected async route promises. |
| **Validation** | Zod | `zod@4.3.6` (verified compatible with `@modelcontextprotocol/sdk@1.32.3`) | Valibot, Joi | Single schema language shared between REST validation, MCP `inputSchema`/`outputSchema`, and AI SDK tool schemas. |
| **Database & ORM** | PostgreSQL (Neon) + Prisma ORM | `prisma@7.10.1` + `@prisma/adapter-pg@7.10.1` | Drizzle ORM, raw `pg` | Stable v7 with `prisma.config.ts` and `pg` pooler adapter; clean migrations and atomic transactions. |
| **MCP Server & Tools** | Official MCP TypeScript SDK + MCP Inspector | `@modelcontextprotocol/sdk@1.32.3` (verified), `@modelcontextprotocol/inspector@2.20.0` | `@modelcontextprotocol/server@2.6.0` | Official v1.32.3 SDK selected (`ADR-002`) with `StreamableHTTPServerTransport` + `McpServer.registerTool`; verified compatible with `zod@4.3.6`. |
| **Agent Orchestration** | Vercel AI SDK + MCP Client | `ai@7.1.17`, `@ai-sdk/mcp@2.0.121` (verified Phase 3) | LangChain JS, custom loop | Native tool calling (`maxRetries: 0` + `onStepFinish` mid-turn resume), SSE streaming, and `createMCPClient` over Streamable HTTP `/mcp`. |
| **LLM Providers** | Groq (Primary) + Gemini (Optional) | `@ai-sdk/groq@4.0.101`, `@ai-sdk/google@4.0.148` (verified Phase 3) | OpenAI, Anthropic | Groq `openai/gpt-oss-120b` (`reasoningEffort: low`) with automatic mid-turn fallback to `openai/gpt-oss-20b` and `qwen/qwen3.8-27b` (`131k` context; free-tier 8,000 TPM per-model buckets). |
| **Security & Auth** | Argon2id + Signed JWT (`jose`) | `argon2@0.45.3`, `jose@5.x/6.x` | `bcryptjs`, `jsonwebtoken` | Argon2id is OWASP's top password hash; `jose` is standard, zero-native-dep JWT signing/verification. |
| **Testing** | Vitest + Supertest + Playwright | `vitest@5.1.2`, `@playwright/test@^1.52.0` (verified Phase 4) | Jest | Fast TypeScript-native unit/integration tests + Chromium desktop/mobile E2E tests. |
| **Deployment** | Vercel (Web) + Railway/Render (Server) + Neon (DB) | Verified free/hobby tiers | Fly.io, AWS ECS | Zero-cost/low-cost student deployment; Neon does not auto-delete DB after 30 days (unlike Render free PG). |

---

## 2. Compatibility Risks & Contingency Notes

1. **Zod v4 vs MCP SDK / AI SDK Peer Dependencies:**
   - `zod@4.6.7` is latest, while some packages in the MCP / AI SDK ecosystem may still expect `zod@^3.24` or `zod/v4` subpaths.
   - **Action in Phase 1/2:** Check `pnpm` peer warnings at install time; if `@modelcontextprotocol/sdk` or `@ai-sdk/mcp` requires Zod v3, pin `zod@^3.24` consistently across the monorepo (recorded in `DECISIONS.md`).
2. **Groq Live Quota & Multi-Model Resumption (Verified Phase 3):**
   - Verified Groq free-tier limits on the configured key (`100` RPD/burst headers, `8,000` TPM **per model**, `131,072` context on `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`). Setting `reasoningEffort: "low"`, compacting MCP payloads inside `mcpClient.ts`, `maxRetries: 0`, and `onStepFinish` mid-turn fallback across models cleanly prevents 25s timeout hangs under TPM throttling.
3. **Cold Starts on Render vs Railway:**
   - Render Free spins down after 15 min inbound inactivity (30–60s cold start), which could time out external MCP evaluators. Prefer **Railway** (fast wake, \$5/mo free credit) or keep-alive `/health` monitoring during grading.
4. **Windows Native Build (`argon2`):**
   - If `argon2@0.45.3` lacks a prebuilt binary or hits Python/MSVC errors on Windows, swap cleanly to `@node-rs/argon2` (zero C++ build toolchain) behind the same `hashPassword`/`verifyPassword` interface.

---

## 3. Approved Decisions & Remaining Choices

- **Frontend Visual Identity:** **Approved & Implemented in Phase 4** — **Warm Kitchen Editorial** (`#FAF7F2` warm ivory, `#1C1917` charcoal, `#E85D04` saffron orange, `Fraunces` + `Plus Jakarta Sans` + `JetBrains Mono`, liquid-glass surfaces, custom SVG `BrandMark`).
- **Hosting Account Choice:** User to confirm Railway vs Render for `apps/server` before Phase 7 deployment.
