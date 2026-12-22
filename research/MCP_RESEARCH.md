# MCP SDK & Protocol Research — Twiggy Genie

**Research Date:** 2026-12-22  
**Sources Checked:** npm registry (`npm view`), official Model Context Protocol documentation (`modelcontextprotocol.io`), `@ai-sdk/mcp` docs (`ai-sdk.dev`), GitHub MCP TypeScript SDK.

---

## 1. Package Ecosystem & Verified Versions

| Package | Verified Latest Version (npm) | Role / Status | Notes |
|---|---:|---|---|
| `@modelcontextprotocol/sdk` | `1.32.3` | v1 maintenance line (monolithic client + server) | Implements `2025-11-25` MCP spec; exposes `McpServer` & `StreamableHTTPServerTransport` directly for Express |
| `@modelcontextprotocol/server` | `2.6.0` | v2 modular server line | Implements `2026-07-28`+ MCP spec; uses `createMcpHandler` + `@modelcontextprotocol/node` |
| `@modelcontextprotocol/inspector` | `2.20.0` | Official CLI + Web UI testing tool | Supports Streamable HTTP (`http://.../mcp`) and bearer header config |
| `@ai-sdk/mcp` | `2.0.121` | Vercel AI SDK MCP client | Connects via `createMCPClient({ transport: { type: 'http', url, headers } })` or `StreamableHTTPClientTransport` |
| `zod` | `4.6.7` | Schema validation & typed tool schemas | Both MCP SDK lines support Zod schemas; verify v1 vs v2 Zod v4 peer compatibility on install |

### SDK Line Selection: `@modelcontextprotocol/sdk` (v1.32.3) vs `@modelcontextprotocol/server` (v2.6.0)
- **Research Finding:** `@modelcontextprotocol/server` (`2.6.0`) is the newer modular v2 line, while `@modelcontextprotocol/sdk` (`1.32.3`) is the widely deployed v1 line with explicit `StreamableHTTPServerTransport` Express examples and broad compatibility with `@ai-sdk/mcp` (`StreamableHTTPClientTransport`) and third-party external MCP clients/evaluators.
- **Recommendation (recorded in `DECISIONS.md` as ADR-002):** During Phase 2 setup, verify `@ai-sdk/mcp@2.0.121` + `@modelcontextprotocol/inspector@2.20.0` compatibility with `@modelcontextprotocol/server@2.6.0` vs `@modelcontextprotocol/sdk@1.32.3` (specifically checking if `@ai-sdk/mcp` depends on `@modelcontextprotocol/sdk` v1 internally or supports v2). Prefer `@modelcontextprotocol/sdk` (`1.32.3`) if external evaluator/client compatibility or `@ai-sdk/mcp` peer dependencies favor v1, or `@modelcontextprotocol/server` (`2.6.0`) if clean interoperability is confirmed in Phase 2 smoke tests.

---

## 2. Streamable HTTP Transport (`/mcp`) Architecture

Streamable HTTP replaces the older dual-endpoint SSE transport (`/sse` + `/messages`) with a **single unified endpoint** (`/mcp`):
- **`POST /mcp`**: Client sends JSON-RPC requests (`initialize`, `tools/list`, `tools/call`, notifications). Server responds with `application/json` (for standard tool calls) or `text/event-stream` (for streaming responses/notifications), attaching `Mcp-Session-Id` header when stateful.
- **`GET /mcp`**: Optional server-initiated SSE stream for an established `Mcp-Session-Id`.
- **`DELETE /mcp`**: Graceful session termination.

### Stateful vs Stateless Streamable HTTP on `/mcp`
- **Important Deployment Insight:** On free-tier PaaS (Render/Railway) or serverless/restarting processes, in-memory `Map<sessionId, transport>` fails if the server restarts mid-session or if an external evaluator sends isolated stateless `POST /mcp` calls without reusing `Mcp-Session-Id`.
- **Selected Design:** Support **stateless per-request (or short-lived session) Streamable HTTP** where authentication happens on *every* HTTP request via `Authorization: Bearer <token>`, and the authenticated `userId` is bound to the request context (`AsyncLocalStorage` or per-request `McpServer` factory), while all persistent state (carts, confirmations, orders) lives in PostgreSQL—never in transport memory!
- **Note on External Client Compatibility:** Some external MCP clients initialize once and reuse `Mcp-Session-Id`, while others send stateless requests. Supporting optional `Mcp-Session-Id` reuse *plus* graceful fallback / stateless `POST /mcp` handling ensures maximum compatibility with MCP Inspector, Claude Desktop/Cursor remote MCP bridges, `@ai-sdk/mcp`, and automated judge harnesses.

---

## 3. Typed Input & Output Schemas (`structuredContent`)

- MCP supports `inputSchema` (Zod object) AND `outputSchema` (Zod object) on tool registration (`server.registerTool(...)` / `server.tool(...)`).
- Returning `{ content: [{ type: "text", text: JSON.stringify(payload) }], structuredContent: payload }` satisfies both:
  1. Legacy/text-only MCP clients (read `content[0].text`).
  2. Schema-aware MCP clients and automated evaluators (validate `structuredContent` against `outputSchema`).
- Tool errors can set `isError: true` with a deterministic JSON payload `{ error: { code, message, details } }` in both `content` and `structuredContent` (or JSON-RPC error for transport/auth failures).

---

## 4. Per-User Bearer Token Authentication

- Every request to `/mcp` (`POST`, `GET`, `DELETE`) passes through Express authentication middleware *before* reaching the MCP transport.
- Missing/invalid/expired `Authorization: Bearer <token>` returns HTTP `401 Unauthorized` with JSON error (`UNAUTHENTICATED`) and `WWW-Authenticate: Bearer` header.
- Valid token resolves `{ userId, tokenType, jti }` from verified JWT + active user lookup in PostgreSQL, guaranteeing that **even if a caller or LLM passes no `user_id` (or tries to spoof one), the tool always executes strictly scoped to the authenticated token's `userId`**.

---

## 5. Testing & Verification Plan with MCP Inspector

Verified CLI & UI commands for Phase 2:
- Web UI: `npx @modelcontextprotocol/inspector` → connect Streamable HTTP to `http://localhost:4000/mcp` with `Authorization: Bearer <token>`.
- CLI automated check:
  ```bash
  npx @modelcontextprotocol/inspector --cli --catalog mcp.json --server twiggy-genie --method tools/list
  ```
- Unverified until Phase 2 runtime check: exact header flag syntax in `@modelcontextprotocol/inspector@2.20.0` CLI vs `mcp.json` catalog file. Mark for verification in Phase 2.
