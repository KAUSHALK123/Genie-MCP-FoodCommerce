# Next Session Handover — Starting Phase 3 (Genie AI Agent)

**Current Status:** Phase 2 (Remote Streamable HTTP MCP Server `/mcp`) is **COMPLETE & VERIFIED**.  
**Next Phase:** **Phase 3 — Genie AI Agent** (Requires explicit user approval before starting!)

---

## Mandatory Boot Reading for Phase 3
1. `AGENTS.md`
2. `prd/02_FIXED_REQUIREMENTS.md` (`REQ-M4-01..09`)
3. `prd/08_AGENT_DESIGN.md`
4. `prd/09_SECURITY_GUARDRAILS.md`
5. `research/AGENT_FRAMEWORK_RESEARCH.md` & `research/LLM_PROVIDER_RESEARCH.md`
6. `tracking/PROGRESS.md`, `tracking/DECISIONS.md`, `tracking/KNOWN_ISSUES.md`
7. `apps/server/src/mcp/transport.ts`, `apps/server/src/mcp/tools.ts`, `apps/server/src/mcp/schemas.ts`, `apps/server/src/mcp/errors.ts`

---

## Phase 3 MCP Integration Contract for Genie

Genie MUST connect over real HTTP to `/mcp` (`MCP_SERVER_URL`) using the user's verified Bearer token—never call `services/commerce.ts` directly as a tool shortcut!

### 1. Connection & Initialization (`@modelcontextprotocol/sdk` or `@ai-sdk/mcp`)
- **Endpoint:** `POST ${API_BASE_URL}/mcp` (e.g., `http://127.0.0.1:${PORT}/mcp` locally or `MCP_SERVER_URL`).
- **Transport:** Stateless Streamable HTTP (`StreamableHTTPClientTransport` or `@ai-sdk/mcp` `{ type: "http", url, headers }`).
- **Auth Header:** `Authorization: Bearer <userBearerToken>` (works identically with `/api/eval/token` and `/api/auth/login` tokens).
- **Cleanup:** Always call `await mcpClient.close()` (and `await transport.close()` if explicit) in a `finally` block per turn.

### 2. Reference Client Initialization, Tool Discovery & Response Parsing
```ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export function parseMcpToolResult(result: {
  isError?: boolean;
  structuredContent?: unknown;
  content?: Array<{ type: string; text?: string }>;
}) {
  if (result.isError) {
    const rawText = result.content?.[0]?.text ?? "{}";
    try {
      return { ok: false as const, error: JSON.parse(rawText) };
    } catch {
      return { ok: false as const, error: { ok: false, error: { code: "MCP_TOOL_ERROR", message: rawText } } };
    }
  }
  if (result.structuredContent !== undefined) {
    return { ok: true as const, data: result.structuredContent };
  }
  const fallbackText = result.content?.[0]?.text ?? "{}";
  return { ok: true as const, data: JSON.parse(fallbackText) };
}

export async function withMcpClient<T>(
  mcpUrl: string,
  bearerToken: string,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers: { Authorization: `Bearer ${bearerToken}` } },
  });
  const client = new Client({ name: "twiggy-genie-agent", version: "1.0.0" });
  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await client.close();
    await transport.close();
  }
}
```
*(In Phase 3, verify `@ai-sdk/mcp@2.0.121` `createMCPClient` interoperability with this exact error-parsing pattern—because `KI-009` means tool errors return `{ isError: true, content: [{ type: "text", text: JSON }] }` without `structuredContent`, whereas successes return both `content` and schema-validated `structuredContent`.)*

### 3. Available Tools (`13`)
- **Mandatory (`8`):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- **Supporting (`5`):** `update_cart_item`, `remove_from_cart`, `clear_cart`, `get_user_profile`, `get_order_history`

### 4. Confirmation, High-Value Gate & Budget Propagation Rules for Genie
1. **Never bypass human consent:** `preview_order` returns `confirmation_id` and `requires_high_value_confirmation`. Genie MUST present the preview to the user and **stop the turn**—never calling `place_order` in the same LLM loop as `preview_order`!
2. **Server-enforced turn boundary:** On the next turn when the user explicitly confirms (or clicks UI Confirm), `apps/server` records `humanApprovedAt` (and `highValueApprovedAt` via a second confirmation when `totalPaise > 200000`) on `OrderConfirmation` before allowing `place_order`.
3. **Budget propagation:** Extract per-request budget limits from natural language (e.g., *"under ₹300"*) and pass `max_budget_rupees` on `add_to_cart`, `update_cart_item`, and `preview_order` so PostgreSQL persists `activeBudgetPaise` (`Math.min` tightening).

### 5. Remaining Limitations & Prerequisites for Phase 3
- **Public deployment:** `/mcp` is verified locally; public HTTPS deployment and live remote testing occur in Phase 7.
- **External desktop clients:** Claude Desktop / Cursor desktop integrations are documented in `README.md` (`mcp.json`) and remain unverified interactively until tested in those GUI apps.
- **Required Keys for Phase 3:** Populate `GEMINI_API_KEY` (and optionally `GROQ_API_KEY`) in root `.env` before live LLM agent testing.
