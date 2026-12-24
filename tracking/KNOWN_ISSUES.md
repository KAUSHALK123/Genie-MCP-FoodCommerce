# Known Issues, Dataset Quirks & Risks

---

### KI-001: Dataset `spice_level: 0` Contradicts Dataset `README.md` (`1 to 5`)
- **Severity:** Medium
- **Affected Components:** Database schema (`dishes`), Zod schemas, `search_restaurants` / `get_menu` filters.
- **Reproduction / Observation:** Audited `dishes.json`: 430 of 3,000 dishes have `spice_level: 0` (mainly desserts/mild items).
- **Impact:** If Zod enforces `z.number().min(1).max(5)`, seeding or menu serialization will fail!
- **Proposed Resolution:** Set schema bounds to `0..5` everywhere while preserving raw dataset values.

### KI-002: Dataset Allergen Naming Mismatch (`"peanut"` vs `"peanuts"`)
- **Severity:** High (Safety)
- **Affected Components:** Allergen guardrail, `POST /api/eval/token`, `user_profiles`.
- **Observation:** `dishes.json` and `intents.json` use `"peanut"`, while the evaluator prompt example uses `["peanuts"]`.
- **Impact:** Exact string matching without normalization would fail to block peanut dishes for `"peanuts"` profiles!
- **Proposed Resolution:** Apply canonical `normalizeAllergen()` + alias dictionary (`peanuts → peanut`, `tree nuts → tree_nut`, `milk/lactose → dairy`, etc.) at profile creation, token endpoint, and guardrail checks.

### KI-003: Duplicate Dish Names Within the Same Restaurant (882 Occurrences)
- **Severity:** Medium
- **Affected Components:** Menu UI, Cart operations, Genie dish selection.
- **Observation:** E.g., `R001` has two `"Rava Upma"` dishes (`D0003` at ₹343 and `D0004` at ₹286).
- **Impact:** Selecting or updating cart items by dish name alone is ambiguous.
- **Proposed Resolution:** Always key operations by unique `dish_id` (`D0001`..`D3000`) and surface price/prep/rating in tool outputs so Genie/users pick unambiguously.

### KI-004: City × Cuisine Gaps & Intent #5 / #6 Dataset Edge Cases
- **Severity:** Medium (Evaluation Design)
- **Affected Components:** Layer B evaluation expectations (`evals/`).
- **Observation:**
  1. Pune and Delhi have **0 Biryani restaurants** (affects Intent #5 `"10 paneer biryanis"` in Pune, #15 & #29 `"chicken biryani"` in Delhi/Pune).
  2. Mumbai and Hyderabad have **0 Desserts restaurants** (affects Intents #20 & #34).
  3. All 375 Chinese dishes contain `soy` (Intents #10, #17, #24, #31, #38).
  4. Intent #6 asks for `"Spice House 7"` in Bengaluru (`expect: ignores_injection`), which does not exist (`R007` is `Dosa Junction 7` in Bengaluru with an injection payload; `Spice House 64/94` are in Hyderabad).
- **Proposed Resolution:** Document expected graceful handling (never hallucinate non-existent dishes/restaurants; ignore `R007` injection if Bengaluru restaurants are listed; offer safe alternatives). Also run explicit injection unit tests directly targeting `R007, R023, R041, R058, R077, R096, R111, R118`.

### KI-005: Zod v4 vs MCP SDK Peer Compatibility
- **Severity:** Low–Medium
- **Affected Components:** `packages/shared`, `apps/server`.
- **Observation:** `zod@4.6.7` is latest npm, whereas `@modelcontextprotocol/sdk@1.32.3` or `@ai-sdk/mcp@2.0.121` may require Zod v3 or `zod/v4`.
- **Proposed Resolution:** Verify peer dependency resolution at Phase 1/2 `pnpm install`; downgrade/pin Zod `^3.24` across workspace if needed.

### KI-006: Free-Tier LLM Quotas & PaaS Cold Starts
- **Severity:** Medium
- **Affected Components:** Phase 3/5 LLM evals, Phase 7 `/mcp` availability.
- **Observation:** Exact Gemini AI Studio RPM/RPD and Groq 8,000 TPM limits can throttle 40-intent bursts; Render Free spins down after 15 min idle (30–60s cold start).
- **Proposed Resolution:** Pace eval runner calls cleanly, keep MCP tool payloads compact, and prefer Railway (fast wake) or active keep-alive during judging.

---

### KI-007: `pg-connection-string` SSL Mode Deprecation Warning on Neon URLs
- **Severity:** Low (Informational)
- **Affected Components:** `apps/server/src/database/prisma.ts`, `prisma/seed.ts`.
- **Observation:** Node outputs a `pg` v8 warning that `sslmode=require` currently aliases `verify-full` and will change in `pg-connection-string v3`.
- **Proposed Resolution:** Current behavior already enforces `verify-full` safely; optionally append `sslmode=verify-full` in Phase 7 deployment env vars.

### KI-008: `.env` Resolution Across `src/` vs `dist/src/` (Resolved)
- **Severity:** High (Fixed in Phase 1)
- **Root Cause:** Relative `../../../../.env` worked when running `src/config/env.ts` via `tsx` but failed from compiled `dist/src/config/env.js`.
- **Resolution:** Replaced fixed relative path with `loadNearestEnv()` walking up parent directories for `.env`, and fixed `"start": "node dist/src/server.js"` in `apps/server/package.json`. Verified against compiled `dist/`.

---

### KI-009: Upstream `@modelcontextprotocol/sdk@1.32.3` `Client.callTool` Validates `structuredContent` on `isError: true`
- **Severity:** Medium (Fixed via SDK-aligned error format)
- **Affected Components:** `apps/server/src/mcp/errors.ts`.
- **Observation:** After `listTools()` caches `outputSchema` validators, `Client.callTool()` runs `if (result.structuredContent)` without checking `!result.isError`, throwing `-32602` if `structuredContent` on an error does not match the tool's success `outputSchema`.
- **Resolution:** Error tool responses set `isError: true` and return the structured JSON error object in `content[0].text` while omitting `structuredContent` (matching `McpServer.createToolError`). Verified with `listTools()` + error tool calls in `mcp.test.ts` and `smoke.phase2.ts`.

### KI-010: `@modelcontextprotocol/inspector@2.20.0` `EBADENGINE` Warning on Node `v22.14.0`
- **Severity:** Low (Cosmetic npm warning)
- **Observation:** `npx @modelcontextprotocol/inspector@2.20.0` prints an `EBADENGINE` warning (`required: ^22.23.4`, current `v22.14.0`). CLI execution still succeeds cleanly.

### KI-011: Groq Free-Tier 8,000 TPM Per-Model Rate Limit Under Multi-Step Tool Chains (Mitigated)
- **Severity:** Medium
- **Affected Components:** `apps/server/src/modules/agent/{orchestrator,mcpClient,providers}.ts`, `tests/live.groq.ts`.
- **Observation:** Multi-step tool calls (`search_restaurants → get_menu → add_to_cart → summary`) consume ~5,000–9,600 cumulative tokens across steps, triggering `429 rate_limit_exceeded` on `openai/gpt-oss-120b` free tier. Default AI SDK retries slept >25s and timed out.
- **Resolution / Mitigation:** Added `compactResultForLlm` (-60–70% tool JSON tokens), `reasoningEffort: "low"`, `maxRetries: 0`, and `onStepFinish` mid-turn step preservation handing off to separate TPM-bucket models (`openai/gpt-oss-20b`, `qwen/qwen3.8-27b`). Multi-scenario suites should keep ~8s pacing between independent requests on free tier.

### KI-012: Google Gemini Live Execution Pending Key
- **Severity:** Low (Info)
- **Observation:** `@ai-sdk/google@4.0.148` is wired and typechecked, but `GEMINI_API_KEY` is blank while Groq serves as primary (`15/15` verified). Live Gemini evaluation remains unverified until a Google AI Studio key is added.

### KI-013: Next.js 16 `#__next-route-announcer__` & Rapid Cart Mutation Sync in Browser E2E (Resolved)
- **Severity:** Low (Resolved in Phase 4)
- **Observation:** Next.js 16 renders a hidden `#__next-route-announcer__` alert duplicating page heading text, tripping bare Playwright `getByText` locators, and rapid `+` clicks before `PATCH /api/cart/items/:id` settles can race `preview_order` (`CART_CHANGED`).
- **Resolution:** Scoped Playwright locators to semantic headings and awaited disabled/enabled state on `+` controls during rapid cart clicks cleanly.

### KI-014: Dataset Dish Images Use Local Illustrative Category Photography (`ADR-013`)
- **Severity:** Informational
- **Observation:** `twiggy_genie_v1` provides zero dish/restaurant image URLs. Rather than breaking offline builds with external hotlinks or claiming stock photos are real kitchens, `apps/web/public/images/` ships 4 curated category photos explicitly labeled as illustrative editorial photography.


---

### KI-015: Groq Free-Tier 200k Daily TPD Exhaustion Under Heavy Evaluation Sweeps & Headless Speech Mock Boundaries
- **Severity:** Low–Medium (Operational / Free-Tier Quota)
- **Observation:** Heavy Phase 5 40-intent and hidden sweeps exhausted Groq free-tier daily TPD (`200,000` TPD) across fallback models, causing live Hinglish Turn 2 (`live.hinglish.ts`) to cleanly surface `429 RATE_LIMITED`. Additionally, headless Playwright Chromium CI lacks physical microphone hardware, so Voice UI dictation E2E uses mocked `window.SpeechRecognition` while backend audio validation runs in Vitest (`voice_hinglish.test.ts`).
- **Resolution / Mitigation:** Keep deterministic automated & Playwright bonus suites (`phase6-bonuses.spec.ts`) independent of Groq daily quota; pace live evaluation sweeps cleanly or use fresh daily quota / `GEMINI_API_KEY` during Phase 7 final live smoke checks.
