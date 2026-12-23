# LLM Provider Research — Twiggy Genie

**Research Date:** 2026-12-22  
**Goal:** Select reliable, low-cost / free-tier compatible primary and fallback LLM providers with strong native tool calling, structured outputs, and streaming.

---

## 1. Primary Provider: Google Gemini API (`@ai-sdk/google@4.0.148`)

### Verified Findings
- **Free Tier Availability:** Google AI Studio offers a **$0 Free Tier** with strict RPM/RPD rate limits. Note that prompts/responses sent on the Free Tier may be used by Google for product improvement, whereas Pay-as-you-go (Paid Tier) guarantees data confidentiality and higher limits.
- **Model Selection Caution:** As of late 2026, older Gemini 2.5 models are transitioning/deprecated in favor of newer Gemini 3.x / Flash / Flash-Lite lines.
  - **Unverified Detail:** Exact active model IDs and current RPM/TPM/RPD quotas in the student's personal Google AI Studio account cannot be verified without an API key.
  - **Recommendation:** Configure the model ID purely via environment variable (`LLM_MODEL`), defaulting to the current recommended Gemini Flash model available in AI Studio at Phase 3 time (e.g., verify via `GET https://generativelanguage.googleapis.com/v1beta/models` using the user's key in Phase 3).
- **Capabilities:** Native function/tool calling, streaming text + tool calls, JSON schema / structured outputs, large context window.

---

## 2. Optional Fallback Provider: Groq (`@ai-sdk/groq@4.0.101`)

### Verified Findings
- **Free Tier Availability:** Groq offers a free developer plan (no credit card required, organization-scoped).
- **Current Self-Serve Models & Pricing (verified via search, 2026):**
  - `openai/gpt-oss-20b`: \$0.075 / 1M input, \$0.30 / 1M output (131k context)
  - `openai/gpt-oss-120b`: \$0.15 / 1M input, \$0.60 / 1M output (131k context)
  - `qwen/qwen3.8-27b` (Preview): \$0.80 / 1M input, \$4.00 / 1M output (131k context)
  - *(Note: Legacy Llama 3.1 8B / 3.3 70B moved out of self-serve for new accounts.)*
- **Free Tier Rate Limits:** Roughly 10–30 RPM, 100–1,000 RPD, **8,000 TPM**, **200,000 TPD** per model.
- **Critical Token-Limit Warning:** Because Groq's free tier enforces ~8,000 TPM and MCP tool JSON schemas count toward input tokens, sending huge menus or verbose tool schemas to Groq will rapidly hit `429 Rate Limit`.
  - **Mitigation:** Keep MCP tool schemas concise, paginate `search_restaurants` and `get_menu` (never dump all 25 dishes unfiltered if a compact projection suffices, or return compact dish fields), and keep system prompts tight (~600–900 tokens).

---

## 3. Provider Fallback & Cost-Tracking Design

- **Primary:** Gemini Flash-class model via `@ai-sdk/google`.
- **Fallback:** Configurable fallback to Groq (`openai/gpt-oss-120b` or `qwen/qwen3.8-27b`) on transient `429` / `5xx` errors or if `LLM_PROVIDER=groq` is selected.
- **Cost & Token Tracking:** Every `generateText` / `streamText` call records `promptTokens`, `completionTokens`, `totalTokens`, `provider`, `model`, and estimated USD cost in `conversation_messages` and `evaluation_results` using a configurable per-model price table (recording `$0.00` when free-tier is active, plus estimated equivalent commercial cost for transparency).

---

## 4. Phase 3 Live Verification Results (2026-12-23)
- **Live Groq `/models` Audit:** Verified `11` models available on the configured key (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `openai/gpt-oss-safeguard-20b`, `qwen/qwen3.8-27b`, `131,072` context each).
- **Selected Configuration:** Primary `groq` `openai/gpt-oss-120b` (`providerOptions: { groq: { reasoningEffort: "low" } }`, `maxRetries: 0`, `maxOutputTokens: 1024`), automatic mid-turn fallback to `openai/gpt-oss-20b` and `qwen/qwen3.8-27b`.
- **Measured Behavior Across 15 Live Scenarios (`pnpm --filter @twiggy/server test:live-groq`):** `15/15` passed, `53,904` total tokens across all scenarios, `3,865 ms` average latency. Compacting `search_restaurants` / `get_menu` / `cart` JSON projections returned to the LLM inside `mcpClient.ts` kept per-turn tokens well within Groq's 8,000 TPM per-model free tier, while `onStepFinish` step preservation prevented any duplicate cart mutations during `429` mid-turn model handoffs.
- **Unverified Item:** Google Gemini AI Studio live run remains untested while `GEMINI_API_KEY` is blank.
