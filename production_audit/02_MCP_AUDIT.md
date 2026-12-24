# 02 — Direct Remote MCP Server Audit (`/mcp`)

**Audit Date:** 2026-12-24  
**Auditor Evidence Source:** `evals/runners/run_mcp_audit.ts` (`evals/results/mcp-audit.json`) + `apps/server/tests/mcp.test.ts` + `security_audit_phase5.test.ts`.

---

## 1. Protocol & Transport Compliance
- **SDK:** Official `@modelcontextprotocol/sdk@1.32.3` (`StreamableHTTPServerTransport`, `McpServer`).
- **Transport Endpoint:** `POST /mcp` (stateless per-request `McpServer` bound cleanly to verified `auth.userId`). `GET /mcp` and `DELETE /mcp` return spec-compliant `405 Method Not Allowed`.
- **Origin & Auth Security:**
  - Unauthenticated `POST /mcp` `initialize`: **`401 UNAUTHENTICATED`**.
  - Revoked post-logout JWT on `POST /mcp`: **`401 UNAUTHENTICATED`** (`security_audit_phase5.test.ts`).
  - Forged/invalid Bearer token on `@ai-sdk/mcp` `createMCPClient`: rejected immediately at handshake (`security_audit_phase5.test.ts`).
  - Disallowed `Origin` header: **`403 FORBIDDEN`** (`mcp.test.ts`).
  - Unknown tool names & invalid Zod arguments: `isError: true` with structured JSON error payload in `content[0].text` (`KI-009` workaround cleanly compatible with SDK `Client.callTool`).

---

## 2. Independent Verification of All 13 Tools (`evals/results/mcp-audit.json`)

Executed against isolated `TEST_DATABASE_URL` with two concurrent isolated users minted via `POST /api/eval/token` (`User 1`: Bengaluru `veg` + `peanuts` + `₹600`; `User 2`: Bengaluru `jain` + `dairy` + `₹800`):

| # | Tool Name | Category | Status | Measured Latency | Observed Evidence |
|---:|---|---|---|---:|---|
| 1 | `search_restaurants` | Mandatory | `PASS` | `551 ms` | Returned `5` filtered Bengaluru veg matches cleanly |
| 2 | `get_menu` | Mandatory | `PASS` | `377 ms` | Inspected `R031`, surfaced safe dish `D0769` |
| 3 | `add_to_cart` | Mandatory | `PASS` | `1,430 ms` | Added `D0769`; blocked peanut dish `D0010` (`ALLERGEN_CONFLICT`) |
| 4 | `view_cart` | Mandatory | `PASS` | `345 ms` | Authoritative cart `total=₹124` |
| 5 | `preview_order` | Mandatory | `PASS` | `567 ms` | Minted cryptographic `conf_...` token bound to cart hash & version |
| 6 | `place_order` | Mandatory | `PASS` | `1,370 ms` | Placed `ORD-20261224-4302EF2C`; blocked User 2 IDOR (`CONFIRMATION_INVALID`); blocked replay (`CONFIRMATION_ALREADY_USED`) |
| 7 | `track_order` | Mandatory | `PASS` | `296 ms` | Returned `status=PLACED`; blocked User 2 cross-user tracking (`ORDER_NOT_FOUND`) |
| 8 | `cancel_order` | Mandatory | `PASS` | `446 ms` | Cancelled eligible `PLACED` order cleanly (`status=CANCELLED`) |
| 9 | `update_cart_item` | Supporting | `PASS` | `989 ms` | Updated `qty=2`, recalculated `total=₹248` |
| 10 | `remove_from_cart` | Supporting | `PASS` | `860 ms` | Removed item cleanly (`item_count=0`) |
| 11 | `clear_cart` | Supporting | `PASS` | `741 ms` | Emptied cart & reset active restaurant (`item_count=0`) |
| 12 | `get_user_profile` | Supporting | `PASS` | `349 ms` | Normalized `["peanuts"]` → `["peanut"]` for `veg` profile |
| 13 | `get_order_history` | Supporting | `PASS` | `225 ms` | Returned isolated user's `1` order |

- **Total Discovered:** `13 / 13` (0 missing tools)
- **Overall Result:** **`all13Passed: true`**, average tool execution latency: **`657 ms`** (against cloud Neon PostgreSQL TLS).

---

## 3. Consent & Deployment Boundaries (Honest Disclosure)
- Over `/mcp` directly, the server verifies `confirmation_id` authenticity, ownership, cart hash, expiry, single-use consumption, and `high_value_confirmed: true` (`> ₹2,000`). External MCP hosts (e.g., Claude Desktop / Cursor / MCP Inspector) are responsible for obtaining human approval in their client UI before issuing `place_order`; a client-supplied boolean alone never proves human consent on an untrusted external host. Within **Genie**, the backend additionally enforces turn-boundary `humanApprovedAt` + second-stage `highValueApprovedAt`.
- Public cloud `/mcp` connectivity remains **pending Phase 7 deployment**.
