# MCP SDK & Protocol Research — Twiggy Genie

**Research & Verification Date:** 2026-12-23 (Phase 2)  
**Verified Installed Versions:** `@modelcontextprotocol/sdk@1.32.3`, `zod@4.3.6`, `@modelcontextprotocol/inspector@2.20.0`

---

## 1. SDK Selection & Verified API Surface (`ADR-002` Resolved)

- **Selected Package:** `@modelcontextprotocol/sdk@1.32.3` (official MCP TypeScript SDK).
- **Verified Peer Compatibility:** `zod@^3.25 || ^4.0` — works cleanly with our monorepo `zod@4.3.6` with zero peer conflicts.
- **Verified Server APIs (Inspected from `dist/esm/server/*.d.ts`):**
  - `McpServer` from `@modelcontextprotocol/sdk/server/mcp.js`
  - `server.registerTool(name, { title, description, inputSchema, outputSchema, annotations }, handler)`
  - `StreamableHTTPServerTransport` from `@modelcontextprotocol/sdk/server/streamableHttp.js`
  - Method: `await transport.handleRequest(req, res, req.body)` (NOT older `handlePostMessage` / `handlePostRequest` blog snippets).
- **Verified Client APIs (Inspected from `dist/esm/client/*.d.ts`):**
  - `Client` from `@modelcontextprotocol/sdk/client/index.js`
  - `StreamableHTTPClientTransport` from `@modelcontextprotocol/sdk/client/streamableHttp.js`

---

## 2. Important Upstream SDK Behavior Discovered in Phase 2

1. **Stateless Mode Requires Per-Request `McpServer` + Transport:**
   - `WebStandardStreamableHTTPServerTransport` explicitly throws if a stateless (`sessionIdGenerator: undefined`) transport handles more than one request.
   - Therefore, each authenticated `POST /mcp` request creates a fresh request-scoped `McpServer` bound to `auth.userId` + a fresh `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })`, closing both on `res.on("close")`.
2. **Stateless `GET /mcp` and `DELETE /mcp` → `405 Method Not Allowed`:**
   - `StreamableHTTPClientTransport._startOrAuthSse()` explicitly checks `if (response.status === 405) return;` when opening an optional `GET /mcp` stream. Returning `405` matches the MCP Streamable HTTP specification cleanly.
3. **`Client.callTool` `outputSchema` Validation Quirk on `isError: true`:**
   - In `@modelcontextprotocol/sdk@1.32.3` (`client/index.js`), after `listTools()` caches `outputSchema` validators, `callTool()` validates `if (result.structuredContent)` *without* checking `&& !result.isError`.
   - Meanwhile, the server's `McpServer.validateToolOutput()` skips validation when `result.isError === true`, and `McpServer.createToolError()` omits `structuredContent`.
   - **Adopted Pattern:** Successful tool responses return both `content[0].text` and schema-validated `structuredContent`; error responses set `isError: true` and return the structured JSON error object in `content[0].text` without `structuredContent`.

---

## 3. Authentication & Origin Protection

- **Bearer Auth:** `requireMcpBearerAuth` reuses `authenticateBearerToken(token)` from `apps/server/src/middleware/auth.ts`, validating HS256 JWT signature, expiry, and `auth_sessions` DB revocation status (`401 UNAUTHENTICATED` + `WWW-Authenticate: Bearer` on failure).
- **External Client Auth Note:** External clients connect with `Authorization: Bearer <token>` issued by `POST /api/eval/token` or `POST /api/auth/login`. Full OAuth 2.1 Dynamic Client Registration is intentionally out of scope for this bearer-token contract.
- **Origin Guard (DNS Rebinding Protection):** Non-browser programmatic clients (no `Origin` header) are permitted; browser requests carrying an `Origin` header are checked against an allowlist (`WEB_APP_URL`, `localhost:3000`, `localhost:6274` for MCP Inspector UI, `MCP_ALLOWED_ORIGINS`), rejecting disallowed origins with `403`.
