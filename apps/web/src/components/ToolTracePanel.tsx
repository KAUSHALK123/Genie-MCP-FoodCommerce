"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  ShieldAlert,
  Wrench,
  XCircle,
} from "lucide-react";
import type { ToolTraceEntry } from "@/lib/types";

const HUMAN_LABELS: Record<string, { running: string; done: string }> = {
  search_restaurants: { running: "Searching compatible restaurants", done: "Searched restaurants" },
  get_menu: { running: "Inspecting restaurant menu", done: "Checked menu & ingredients" },
  add_to_cart: { running: "Adding dish to cart", done: "Added item to cart" },
  update_cart_item: { running: "Updating item quantity", done: "Updated cart quantity" },
  remove_from_cart: { running: "Removing dish from cart", done: "Removed item from cart" },
  clear_cart: { running: "Clearing cart", done: "Cleared cart" },
  view_cart: { running: "Reading live cart state", done: "Checked live cart" },
  preview_order: { running: "Validating safety checks & preview", done: "Prepared order preview" },
  place_order: { running: "Placing verified order", done: "Placed order" },
  track_order: { running: "Checking live order status", done: "Checked order status" },
  cancel_order: { running: "Cancelling eligible order", done: "Processed cancellation" },
  get_user_profile: { running: "Loading safety profile", done: "Loaded user profile" },
  get_order_history: { running: "Loading order history", done: "Loaded order history" },
};

export function ToolTracePanel({
  traces,
  defaultExpanded = false,
}: {
  traces: ToolTraceEntry[];
  defaultExpanded?: boolean;
}) {
  const [openAll, setOpenAll] = useState(defaultExpanded);
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  if (traces.length === 0) return null;

  return (
    <div className="my-2 rounded-2xl border border-[#E5DDD0] bg-[#FAF7F2]/90 p-2.5 text-xs">
      <button
        type="button"
        onClick={() => setOpenAll((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left font-medium text-[#57534E] hover:text-[#1C1917]"
      >
        <span className="inline-flex items-center gap-1.5">
          <Wrench className="h-3.5 w-3.5 text-[#E85D04]" aria-hidden="true" />
          <span>
            MCP Tool Execution ({traces.length} {traces.length === 1 ? "call" : "calls"})
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] text-[#E85D04]">
          {openAll ? "Hide trace" : "Inspect MCP trace"}
          {openAll ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {/* Compact status pills when collapsed */}
      {!openAll && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {traces.map((t, i) => {
            const label =
              t.status === "running"
                ? (HUMAN_LABELS[t.toolName]?.running ?? t.toolName)
                : (HUMAN_LABELS[t.toolName]?.done ?? t.toolName);
            return (
              <span
                key={`${t.toolName}-${i}`}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                  t.status === "running"
                    ? "border-[#E85D04]/40 bg-[#FFF1E6] text-[#C94A02]"
                    : t.status === "success"
                      ? "border-[#BBF7D0] bg-[#DCFCE7]/80 text-[#15803D]"
                      : t.status === "blocked"
                        ? "border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]"
                        : "border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]"
                }`}
              >
                {t.status === "running" && <Loader2 className="h-3 w-3 animate-spin" />}
                {t.status === "success" && <CheckCircle2 className="h-3 w-3" />}
                {t.status === "blocked" && <ShieldAlert className="h-3 w-3" />}
                {t.status === "error" && <XCircle className="h-3 w-3" />}
                <span>{label}</span>
                {t.status !== "running" && (
                  <span className="font-mono-code opacity-75">{t.durationMs}ms</span>
                )}
              </span>
            );
          })}
        </div>
      )}

      {/* Detailed Developer Trace Accordion */}
      {openAll && (
        <div className="mt-2.5 space-y-2">
          {traces.map((t, idx) => {
            const expanded = openIdx === idx;
            return (
              <div
                key={`${t.toolName}-${idx}`}
                className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenIdx(expanded ? null : idx)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#F3EDE3]/50"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {t.status === "running" && (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#E85D04]" />
                    )}
                    {t.status === "success" && (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#15803D]" />
                    )}
                    {t.status === "blocked" && (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                    )}
                    {t.status === "error" && (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                    )}
                    <span className="font-mono-code truncate font-semibold text-[#1C1917]">
                      {t.toolName}
                    </span>
                    {t.errorCode && (
                      <span className="font-mono-code rounded bg-[#FEE2E2] px-1.5 py-0.5 text-[10px] font-semibold text-[#991B1B]">
                        {t.errorCode}
                      </span>
                    )}
                  </div>
                  <span className="font-mono-code inline-flex shrink-0 items-center gap-1 text-[11px] text-[#57534E]">
                    <Clock className="h-3 w-3" />
                    {t.durationMs}ms
                    {expanded ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>

                {expanded && (
                  <div className="space-y-2 border-t border-[#E5DDD0] bg-[#FAF7F2] p-3 text-[11px]">
                    <div>
                      <p className="font-semibold uppercase tracking-wider text-[#57534E]">
                        Sanitized Arguments
                      </p>
                      <pre className="font-mono-code mt-1 max-h-40 overflow-auto rounded-lg bg-[#1C1917] p-2.5 text-[#FAF7F2]">
                        {JSON.stringify(t.args ?? {}, null, 2)}
                      </pre>
                    </div>
                    {t.resultSummary && (
                      <div>
                        <p className="font-semibold uppercase tracking-wider text-[#57534E]">
                          Sanitized Result Summary
                        </p>
                        <pre className="font-mono-code mt-1 max-h-52 overflow-auto rounded-lg bg-[#1C1917] p-2.5 text-[#DCFCE7]">
                          {JSON.stringify(t.resultSummary, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
