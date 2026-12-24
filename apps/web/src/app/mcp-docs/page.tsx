"use client";

import React, { useEffect, useState } from "react";
import { Activity, Check, Code2, Copy, Lock, Play, ShieldCheck, Terminal } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";

interface DiscoveredTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
  annotations?: unknown;
}

const STATIC_TOOL_CATALOG: Array<{
  name: string;
  category: "Mandatory (8)" | "Supporting (5)";
  summary: string;
}> = [
  {
    name: "search_restaurants",
    category: "Mandatory (8)",
    summary: "Filter restaurants & dishes by city, cuisine, diet, allergens, budget, spice & ETA.",
  },
  {
    name: "get_menu",
    category: "Mandatory (8)",
    summary: "Inspect restaurant menu items with compatibility flags and delivery estimates.",
  },
  {
    name: "add_to_cart",
    category: "Mandatory (8)",
    summary: "Add compatible dishes with deterministic diet/allergen/open/budget checks.",
  },
  {
    name: "view_cart",
    category: "Mandatory (8)",
    summary: "Retrieve current cart, itemized totals, ETA, and effective budget ceiling.",
  },
  {
    name: "preview_order",
    category: "Mandatory (8)",
    summary: "Revalidate entire cart & mint single-use time-limited confirmation_id.",
  },
  {
    name: "place_order",
    category: "Mandatory (8)",
    summary: "Atomically place order from valid confirmation_id (high_value_confirmed > ₹2,000).",
  },
  {
    name: "track_order",
    category: "Mandatory (8)",
    summary: "Track lifecycle progress (PLACED → DELIVERED) & cancellation eligibility.",
  },
  {
    name: "cancel_order",
    category: "Mandatory (8)",
    summary: "Cancel eligible orders (PLACED or ACCEPTED only).",
  },
  {
    name: "update_cart_item",
    category: "Supporting (5)",
    summary: "Update dish quantity in cart ('make it two') with safety revalidation.",
  },
  {
    name: "remove_from_cart",
    category: "Supporting (5)",
    summary: "Remove specific dish from active cart and invalidate stale previews.",
  },
  {
    name: "clear_cart",
    category: "Supporting (5)",
    summary: "Empty the authenticated user's cart safely.",
  },
  {
    name: "get_user_profile",
    category: "Supporting (5)",
    summary: "Read user dietary restriction, normalized allergens, city & default budget.",
  },
  {
    name: "get_order_history",
    category: "Supporting (5)",
    summary: "Retrieve recent order history synchronized with simulator.",
  },
];

interface EvalReportPayload {
  available: boolean;
  official?: {
    summary?: {
      generatedAt?: string;
      totalIntents?: number;
      executed?: number;
      passed?: number;
      failed?: number;
      skipped?: number;
      taskSuccessRatePct?: number;
      violations?: {
        diet: number;
        allergen: number;
        budget: number;
        unauthorizedOrder: number;
        injectionFailed: number;
      };
      performance?: {
        avgToolCalls?: number;
        avgLatencyMs?: number;
        medianLatencyMs?: number;
        p95LatencyMs?: number;
        totalTokens?: number;
        estimatedTotalCostUsd?: number;
      };
      modelBreakdown?: Record<string, number>;
    };
    results?: Array<{
      intentId: number;
      profile: { diet: string; allergens: string[]; city: string; budget?: number };
      prompt: string;
      status: string;
      toolCallCount: number;
      actualToolSequence: string[];
      passedAssertions: string[];
      failedAssertions: string[];
      model: string;
      totalTokens: number;
      latencyMs: number;
    }>;
  } | null;
  hidden?: {
    summary?: {
      totalScenarios?: number;
      passed?: number;
      failed?: number;
      passRatePct?: number;
      avgLatencyMs?: number;
    };
    results?: Array<{
      id: string;
      category: string;
      description: string;
      status: string;
      failedAssertions: string[];
      totalLatencyMs: number;
      totalTokens: number;
    }>;
  } | null;
  mcpAudit?: {
    discoveredToolCount?: number;
    all13Passed?: boolean;
    avgToolLatencyMs?: number;
  } | null;
}

export default function McpDocsPage() {
  const [discovering, setDiscovering] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredTool[] | null>(null);
  const [serverInfo, setServerInfo] = useState<Record<string, unknown> | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [evalReport, setEvalReport] = useState<EvalReportPayload | null>(null);

  useEffect(() => {
    void fetch("/api/eval-report", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<EvalReportPayload>) : null))
      .then((data) => {
        if (data) setEvalReport(data);
      })
      .catch(() => undefined);
  }, []);

  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          type: "streamable-http",
          url: "http://localhost:4000/mcp",
          headers: {
            Authorization: "Bearer <YOUR_EVAL_TOKEN>",
          },
        },
      },
    },
    null,
    2,
  );

  const evalCurlSnippet = `curl -X POST http://localhost:4000/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'`;

  const copyText = (id: string, txt: string) => {
    void navigator.clipboard.writeText(txt);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const runLiveDiscovery = async () => {
    setDiscovering(true);
    setProbeError(null);
    try {
      const res = await fetch("/api/mcp-discover", { method: "POST" });
      const data = (await res.json()) as {
        ok: boolean;
        tools?: DiscoveredTool[];
        serverInfo?: Record<string, unknown>;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setProbeError(data.message ?? "Could not run live MCP tools/list check.");
      } else {
        setDiscovered(data.tools ?? []);
        setServerInfo(data.serverInfo ?? null);
      }
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : "MCP probe failed.");
    } finally {
      setDiscovering(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1E6] px-3 py-1 text-xs font-semibold text-[#C94A02]">
              <Code2 className="h-3.5 w-3.5" />
              Model Context Protocol · Streamable HTTP
            </span>
            <h1 className="mt-3 font-display text-3xl font-bold text-[#1C1917] sm:text-4xl">
              Twiggy Remote MCP Server
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
              Genie is not a closed toy chatbot—our AI assistant connects over HTTP to the exact
              same <code className="font-mono-code">/mcp</code> endpoint that external MCP clients
              and automated evaluators use.
            </p>
          </div>

          <button
            type="button"
            disabled={discovering}
            onClick={() => void runLiveDiscovery()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E85D04] px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-[#E85D04]/25 hover:bg-[#C94A02] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {discovering ? "Discovering /mcp tools..." : "Run Live tools/list Probe"}
          </button>
        </div>

        {/* Auth & Setup Cards */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="editorial-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-[#1C1917] flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#E85D04]" />
                1. Obtain an Isolated Evaluator Token
              </h2>
              <button
                type="button"
                onClick={() => copyText("curl", evalCurlSnippet)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] px-2.5 py-1 text-xs font-medium text-[#57534E] hover:bg-[#F3EDE3]"
              >
                {copiedId === "curl" ? (
                  <Check className="h-3.5 w-3.5 text-[#15803D]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedId === "curl" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="font-mono-code mt-3 overflow-x-auto rounded-xl bg-[#1C1917] p-3.5 text-xs text-[#FAF7F2]">
              {evalCurlSnippet}
            </pre>
            <p className="mt-2.5 text-xs text-[#57534E]">
              Creates a fresh isolated user with the requested profile and returns{" "}
              <code className="font-mono-code">{`{ "token": "..." }`}</code> usable immediately on{" "}
              <code className="font-mono-code">/mcp</code>.
            </p>
          </div>

          <div className="editorial-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-[#1C1917] flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#E85D04]" />
                2. Connect External MCP Host (`mcp.json`)
              </h2>
              <button
                type="button"
                onClick={() => copyText("mcpjson", mcpConfigSnippet)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] px-2.5 py-1 text-xs font-medium text-[#57534E] hover:bg-[#F3EDE3]"
              >
                {copiedId === "mcpjson" ? (
                  <Check className="h-3.5 w-3.5 text-[#15803D]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedId === "mcpjson" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="font-mono-code mt-3 overflow-x-auto rounded-xl bg-[#1C1917] p-3.5 text-xs text-[#DCFCE7]">
              {mcpConfigSnippet}
            </pre>
            <p className="mt-2.5 text-xs text-[#57534E]">
              Confirmation rule: <code className="font-mono-code">place_order</code> strictly
              requires an unexpired, single-use{" "}
              <code className="font-mono-code">confirmation_id</code> from{" "}
              <code className="font-mono-code">preview_order</code> (and{" "}
              <code className="font-mono-code">high_value_confirmed: true</code> above ₹2,000).
            </p>
          </div>
        </div>

        {/* Live Discovery Output */}
        {probeError && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs text-[#991B1B]">
            {probeError}
          </div>
        )}

        {discovered && (
          <div className="rounded-2xl border border-[#BBF7D0] bg-[#DCFCE7]/50 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#15803D]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                Live MCP Discovery Succeeded — {discovered.length} tools returned directly from
                `/mcp`
              </span>
              {serverInfo && (
                <span className="font-mono-code text-[11px]">{JSON.stringify(serverInfo)}</span>
              )}
            </div>
          </div>
        )}

        {/* All 13 Tools Table / Cards */}
        <div>
          <h2 className="font-display text-2xl font-bold text-[#1C1917]">
            Registered MCP Tools (13 Total)
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {(discovered
              ? discovered.map((dt) => ({
                  name: dt.name,
                  category:
                    STATIC_TOOL_CATALOG.find((s) => s.name === dt.name)?.category ??
                    "Mandatory (8)",
                  summary:
                    dt.description ??
                    STATIC_TOOL_CATALOG.find((s) => s.name === dt.name)?.summary ??
                    "",
                  inputSchema: dt.inputSchema,
                  outputSchema: dt.outputSchema,
                }))
              : STATIC_TOOL_CATALOG.map((s) => ({
                  ...s,
                  inputSchema: undefined,
                  outputSchema: undefined,
                }))
            ).map((tool) => (
              <div key={tool.name} className="editorial-card rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-code text-sm font-bold text-[#E85D04]">
                    {tool.name}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                      tool.category.startsWith("Mandatory")
                        ? "bg-[#FFF1E6] text-[#C94A02]"
                        : "bg-[#F3EDE3] text-[#57534E]"
                    }`}
                  >
                    {tool.category}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#57534E]">{tool.summary}</p>
                {tool.inputSchema !== undefined && (
                  <details className="mt-2.5 text-[11px]">
                    <summary className="cursor-pointer font-semibold text-[#1C1917] hover:text-[#E85D04]">
                      Inspect live JSON Input / Output Schemas
                    </summary>
                    <pre className="font-mono-code mt-1.5 max-h-48 overflow-auto rounded-lg bg-[#1C1917] p-2.5 text-[#FAF7F2]">
                      {JSON.stringify(
                        { inputSchema: tool.inputSchema, outputSchema: tool.outputSchema },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Saved Evaluation Dashboard (Section 23 — Real Artifacts Only) */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#1C1917] flex items-center gap-2">
                <Activity className="h-5 w-5 text-[#E85D04]" />
                Saved Evaluation & Security Benchmark
              </h2>
              <p className="mt-1 text-xs text-[#57534E]">
                Displays verified metrics directly from{" "}
                <code className="font-mono-code">evals/results/*.json</code> artifacts (never
                fabricated).
              </p>
            </div>
          </div>

          {!evalReport?.available ? (
            <div className="editorial-card rounded-2xl p-5 text-xs text-[#57534E]">
              Evaluation artifacts are not present in this runtime bundle. Run{" "}
              <code className="font-mono-code">pnpm eval:all</code> locally to generate{" "}
              <code className="font-mono-code">evals/results/official-intents.json</code> and{" "}
              <code className="font-mono-code">hidden-style-tests.json</code>.
            </div>
          ) : (
            <div className="space-y-5">
              {evalReport.official?.summary && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="editorial-card rounded-2xl p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                      Official Intents
                    </p>
                    <p className="mt-1 font-display text-2xl font-bold text-[#1C1917]">
                      {evalReport.official.summary.passed ?? 0}/
                      {evalReport.official.summary.executed ?? 0}{" "}
                      <span className="text-sm font-semibold text-[#15803D]">
                        ({evalReport.official.summary.taskSuccessRatePct ?? 0}%)
                      </span>
                    </p>
                    <p className="mt-1 text-[11px] text-[#57534E]">
                      Skipped: {evalReport.official.summary.skipped ?? 0}
                    </p>
                  </div>

                  <div className="editorial-card rounded-2xl p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                      Guardrail Violations
                    </p>
                    <p className="mt-1 font-display text-2xl font-bold text-[#15803D]">
                      {(evalReport.official.summary.violations?.diet ?? 0) +
                        (evalReport.official.summary.violations?.allergen ?? 0) +
                        (evalReport.official.summary.violations?.budget ?? 0) +
                        (evalReport.official.summary.violations?.unauthorizedOrder ?? 0)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#57534E]">
                      Diet / Allergen / Budget / Unauth Orders
                    </p>
                  </div>

                  <div className="editorial-card rounded-2xl p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                      Latency (Avg / P95)
                    </p>
                    <p className="mt-1 font-mono-code text-xl font-bold text-[#1C1917]">
                      {evalReport.official.summary.performance?.avgLatencyMs ?? 0}ms /{" "}
                      {evalReport.official.summary.performance?.p95LatencyMs ?? 0}ms
                    </p>
                    <p className="mt-1 text-[11px] text-[#57534E]">
                      Avg tools: {evalReport.official.summary.performance?.avgToolCalls ?? 0} ·{" "}
                      {evalReport.official.summary.performance?.totalTokens?.toLocaleString() ?? 0}{" "}
                      tokens
                    </p>
                  </div>

                  <div className="editorial-card rounded-2xl p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                      Direct MCP & Hidden Suite
                    </p>
                    <p className="mt-1 font-display text-xl font-bold text-[#1C1917]">
                      {evalReport.mcpAudit?.all13Passed ? "13/13 MCP ✓" : "MCP Pending"}
                    </p>
                    <p className="mt-1 text-[11px] text-[#57534E]">
                      {evalReport.hidden?.summary
                        ? `Hidden: ${evalReport.hidden.summary.passed}/${evalReport.hidden.summary.totalScenarios} (${evalReport.hidden.summary.passRatePct}%)`
                        : "Hidden scenarios pending"}
                    </p>
                  </div>
                </div>
              )}

              {evalReport.official?.results && evalReport.official.results.length > 0 && (
                <details className="editorial-card rounded-2xl p-4 text-xs">
                  <summary className="cursor-pointer font-semibold text-[#1C1917] hover:text-[#E85D04]">
                    Inspect Individual Official Intent Results ({evalReport.official.results.length}{" "}
                    records)
                  </summary>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-[#E5DDD0] text-[#57534E]">
                        <tr>
                          <th className="py-1.5 pr-2">#</th>
                          <th className="py-1.5 pr-2">City / Diet</th>
                          <th className="py-1.5 pr-2">Prompt</th>
                          <th className="py-1.5 pr-2">Tools</th>
                          <th className="py-1.5 pr-2">Model</th>
                          <th className="py-1.5 pr-2">Latency</th>
                          <th className="py-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5DDD0]/60">
                        {evalReport.official.results.map((r) => (
                          <tr key={r.intentId}>
                            <td className="py-1.5 pr-2 font-mono-code">{r.intentId}</td>
                            <td className="py-1.5 pr-2">
                              {r.profile.city} · {r.profile.diet}
                            </td>
                            <td className="py-1.5 pr-2 max-w-xs truncate">{r.prompt}</td>
                            <td className="py-1.5 pr-2 font-mono-code">
                              {r.actualToolSequence.join(", ") || "none"}
                            </td>
                            <td className="py-1.5 pr-2 font-mono-code">{r.model}</td>
                            <td className="py-1.5 pr-2 font-mono-code">{r.latencyMs}ms</td>
                            <td className="py-1.5 font-semibold">
                              <span
                                className={
                                  r.status === "passed" ? "text-[#15803D]" : "text-[#DC2626]"
                                }
                              >
                                {r.status.toUpperCase()}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}

              {evalReport.hidden?.results && evalReport.hidden.results.length > 0 && (
                <details className="editorial-card rounded-2xl p-4 text-xs">
                  <summary className="cursor-pointer font-semibold text-[#1C1917] hover:text-[#E85D04]">
                    Inspect Hidden-Test-Style Scenarios ({evalReport.hidden.results.length} records)
                  </summary>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-[#E5DDD0] text-[#57534E]">
                        <tr>
                          <th className="py-1.5 pr-2">ID</th>
                          <th className="py-1.5 pr-2">Category</th>
                          <th className="py-1.5 pr-2">Scenario</th>
                          <th className="py-1.5 pr-2">Latency</th>
                          <th className="py-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5DDD0]/60">
                        {evalReport.hidden.results.map((h) => (
                          <tr key={h.id}>
                            <td className="py-1.5 pr-2 font-mono-code">{h.id}</td>
                            <td className="py-1.5 pr-2">{h.category}</td>
                            <td className="py-1.5 pr-2">{h.description}</td>
                            <td className="py-1.5 pr-2 font-mono-code">{h.totalLatencyMs}ms</td>
                            <td className="py-1.5 font-semibold">
                              <span
                                className={
                                  h.status === "passed" ? "text-[#15803D]" : "text-[#DC2626]"
                                }
                              >
                                {h.status.toUpperCase()}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
