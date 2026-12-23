# Agent Framework Research — Twiggy Genie

**Research Date:** 2026-12-22  
**Verified Packages (npm):** `ai@7.1.17`, `@ai-sdk/google@4.0.148`, `@ai-sdk/groq@4.0.101`, `@ai-sdk/mcp@2.0.121`

---

## 1. Framework Evaluation: Vercel AI SDK vs Alternatives

| Option | Strengths | Tradeoffs / Risks | Verdict |
|---|---|---|---|
| **Vercel AI SDK (`ai` + `@ai-sdk/mcp` + `@ai-sdk/google`)** | First-class TypeScript, native `streamText`/`generateText`, built-in multi-step tool loop (`stopWhen: stepCountIs(N)`), official `@ai-sdk/mcp` adapter for `StreamableHTTPClientTransport`, seamless Next.js streaming (`toUIMessageStreamResponse` / SSE), easy provider swap (`@ai-sdk/google` ↔ `@ai-sdk/groq`) | Rapid major-version cadence (`v7.x`); verify exact v7 `stopWhen` / `maxSteps` API signatures on install | **Selected** (matches proposed stack) |
| **LangChain / LangGraph JS** | Rich graph abstractions | Heavy dependency footprint, steeper boilerplate for simple bounded tool loops, redundant with Vercel AI SDK | Rejected (unnecessary complexity) |
| **Raw Provider SDKs (`@google/genai` + `groq-sdk`)** | Zero abstraction overhead | Must manually normalize tool-call schemas, streaming deltas, and fallback across Gemini/Groq | Rejected (reinvents AI SDK) |

---

## 2. How `@ai-sdk/mcp` Bridges Genie to the Remote `/mcp` Server

Architectural requirement: **Genie must consume the exact same remote MCP endpoint (`/mcp`) that external assistants consume.**

Flow verified in `@ai-sdk/mcp` documentation (`ai-sdk.dev`):
1. Backend receives user chat turn (`POST /api/chat`) authenticated with the user's bearer token / session token.
2. Agent orchestrator instantiates a per-request MCP client:
   ```ts
   const mcpClient = await createMCPClient({
     transport: {
       type: 'http',
       url: process.env.MCP_SERVER_URL!, // e.g. https://api.twiggy.example/mcp
       headers: { Authorization: `Bearer ${userBearerToken}` },
     },
   });
   const tools = await mcpClient.tools();
   ```
3. `tools` are passed directly into `streamText({ model, system, messages, tools, stopWhen: stepCountIs(8), ... })`.
4. Every tool call emitted by the LLM is automatically routed over HTTP `POST /mcp` to the remote Twiggy MCP server, executed with that user's bearer token, and logged for the UI tool-call trace.
5. `await mcpClient.close()` runs in a `finally` block at the end of the turn so connections never leak.

---

## 3. Bounded Execution, Streaming, and Tool Trace

- **Bounded tool loops:** Cap each user turn at `maxSteps = 8` (prevent infinite tool loops or runaway token spend) and an overall turn timeout (e.g., `25s`).
- **Streaming to Next.js UI:** Stream text deltas AND structured tool-call/tool-result events (`tool-call`, `tool-result`, `cart-updated`, `preview-ready`, `error`) so the Genie workspace renders:
  1. Live streaming assistant text.
  2. Expandable, human-readable tool-call trace (tool name, sanitized inputs, duration, result summary/status).
  3. Synchronized right-side Live Cart Panel whenever a cart-mutating tool (`add_to_cart`, `update_cart_item`, `remove_from_cart`, `clear_cart`, `place_order`) completes.
- **Structured Outputs:** For deterministic intent/constraint extraction or evaluation judging where needed, `generateText` with `Output.object({ schema })` (or `generateObject` depending on AI SDK v7 API—verify exact export in Phase 3) ensures typed JSON outputs.

---

## 4. Phase 3 Implementation Notes (`ai@7.1.17` + `@ai-sdk/mcp@2.0.121`)

- Exact v7 signatures verified during Phase 3 implementation: `streamText` takes `stopWhen: stepCountIs(env.AGENT_MAX_STEPS)`, `maxRetries: 0` (critical on Groq free tier so transient `429` errors trigger instant fallback rather than sleeping past `AbortSignal.timeout`), `onStepFinish`, and `fullStream` emitting `{ type: "text-delta", text }` and `{ type: "error", error }`.
- Wrapping `await mcpClient.tools()` per request in `apps/server/src/modules/agent/mcpClient.ts` preserves all dynamically discovered `/mcp` schemas while adding turn-boundary consent enforcement before `place_order`, 2-failure circuit breaking, persisted budget propagation, untrusted bio sanitization, UI SSE event emission (`recommendations`, `cart_sync`, `preview_ready`, `order_placed`), and compact LLM payload projections.
- Vitest deterministic tests import `MockLanguageModelV4` and `convertArrayToReadableStream` directly from `ai/test`.
