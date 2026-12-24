"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  PackageCheck,
  Radio,
  XCircle,
} from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";
import { apiFetch } from "@/lib/api";
import type { OrderRecordView } from "@/lib/types";

const LIFECYCLE_STAGES = [
  { key: "PLACED", label: "Order Placed" },
  { key: "ACCEPTED", label: "Restaurant Accepted" },
  { key: "PREPARING", label: "Preparing Food" },
  { key: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
  { key: "DELIVERED", label: "Delivered" },
] as const;

function OrderTrackingInner() {
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<OrderRecordView | null>(null);
  const [loading, setLoading] = useState(true);
  const [streamConnected, setStreamConnected] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOrderFallback = useCallback(async () => {
    try {
      const res = await apiFetch<{ order: OrderRecordView }>(`/orders/${params.id}/status`);
      setOrder(res.order);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load order.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void loadOrderFallback();

    // Real SSE stream backed by timestamp-driven PostgreSQL lifecycle simulator
    const es = new EventSource(`/api/backend/orders/${encodeURIComponent(params.id)}/stream`, {
      withCredentials: true,
    });

    es.onopen = () => setStreamConnected(true);

    es.addEventListener("order_status", (event) => {
      try {
        const data = JSON.parse((event as MessageEvent).data) as OrderRecordView;
        setOrder(data);
        setLoading(false);
        setStreamConnected(true);
        if (data.status === "DELIVERED" || data.status === "CANCELLED") {
          es.close();
          setStreamConnected(false);
        }
      } catch {
        // ignore parse failure
      }
    });

    es.onerror = () => {
      setStreamConnected(false);
    };

    return () => {
      es.close();
    };
  }, [params.id, loadOrderFallback]);

  const handleCancel = async () => {
    if (!order || !order.cancellable) return;
    setCancelling(true);
    setErrorMsg(null);
    try {
      await apiFetch(`/orders/${params.id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled by user during tracking" }),
      });
      await loadOrderFallback();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Cancellation failed.");
    } finally {
      setCancelling(false);
    }
  };

  const activeIndex = order ? LIFECYCLE_STAGES.findIndex((s) => s.key === order.status) : -1;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link
        href="/orders"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#E85D04]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Order History
      </Link>

      {loading ? (
        <div className="mt-6 space-y-4 animate-pulse">
          <div className="h-36 rounded-3xl bg-[#E5DDD0]/60" />
          <div className="h-52 rounded-3xl bg-[#E5DDD0]/40" />
        </div>
      ) : errorMsg && !order ? (
        <div className="mt-6 rounded-2xl border border-[#FECACA] bg-[#FEE2E2] p-6 text-sm text-[#991B1B]">
          {errorMsg}
        </div>
      ) : order ? (
        <div className="mt-4 space-y-5">
          {/* Header Card */}
          <div className="editorial-card rounded-3xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-code rounded-lg bg-[#F3EDE3] px-2.5 py-1 text-xs font-bold text-[#1C1917]">
                    {order.order_id ?? order.id}
                  </span>
                  {streamConnected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]">
                      <Radio className="h-3 w-3 animate-pulse" />
                      Live SSE Connected
                    </span>
                  )}
                </div>
                <h1 className="mt-2 font-display text-2xl font-bold text-[#1C1917]">
                  {order.restaurant_name}
                </h1>
                {order.delivery_address && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-[#57534E]">
                    <MapPin className="h-3.5 w-3.5 text-[#E85D04]" />
                    {order.delivery_address.label ?? "Address"} —{" "}
                    {order.delivery_address.addressLine ?? order.delivery_address.address_line},{" "}
                    {order.delivery_address.city}
                  </p>
                )}
              </div>

              <div className="text-right">
                <span
                  className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${
                    order.status === "DELIVERED"
                      ? "bg-[#DCFCE7] text-[#15803D]"
                      : order.status === "CANCELLED"
                        ? "bg-[#FEE2E2] text-[#DC2626]"
                        : "bg-[#FFF1E6] text-[#C94A02]"
                  }`}
                >
                  {order.status}
                </span>
                <p className="mt-1.5 flex items-center justify-end gap-1 text-xs text-[#57534E]">
                  <Clock className="h-3.5 w-3.5 text-[#E85D04]" />
                  {order.status === "DELIVERED"
                    ? "Delivered"
                    : order.status === "CANCELLED"
                      ? "Cancelled"
                      : `${order.remaining_minutes ?? order.estimated_eta_minutes} min remaining`}
                </p>
              </div>
            </div>

            {/* Simulated Delivery Disclosure */}
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-xs text-[#57534E]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E85D04]" />
              <span>
                <strong>Simulated Delivery Lifecycle:</strong> Status updates progress
                deterministically from persisted PostgreSQL timestamps via SSE (no live courier GPS
                or real payment processed).
              </span>
            </div>

            {errorMsg && (
              <div className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-xs text-[#991B1B]">
                {errorMsg}
              </div>
            )}

            {/* Progress Stepper */}
            {order.status === "CANCELLED" ? (
              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-[#FECACA] bg-[#FEE2E2]/80 p-4 text-sm font-semibold text-[#991B1B]">
                <XCircle className="h-5 w-5" />
                Order was cancelled at{" "}
                {order.cancelled_at ? new Date(order.cancelled_at).toLocaleTimeString() : "—"}.
              </div>
            ) : (
              <div className="mt-6 grid gap-3 sm:grid-cols-5">
                {LIFECYCLE_STAGES.map((stage, idx) => {
                  const completed = activeIndex >= idx;
                  const isCurrent = activeIndex === idx;
                  const eventMatch = order.timeline?.find((t) => t.status === stage.key);
                  return (
                    <div
                      key={stage.key}
                      className={`rounded-2xl border p-3 text-xs transition ${
                        isCurrent
                          ? "border-[#E85D04] bg-[#FFF1E6]/90 shadow-xs"
                          : completed
                            ? "border-[#BBF7D0] bg-[#DCFCE7]/60"
                            : "border-[#E5DDD0] bg-[#FAF7F2] opacity-65"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        {completed ? (
                          <CheckCircle2
                            className={`h-4 w-4 ${isCurrent ? "text-[#E85D04]" : "text-[#15803D]"}`}
                          />
                        ) : (
                          <PackageCheck className="h-4 w-4 text-[#57534E]" />
                        )}
                        <span className="font-mono-code text-[10px] text-[#57534E]">
                          {idx + 1}/5
                        </span>
                      </div>
                      <p className="mt-2 font-semibold text-[#1C1917]">{stage.label}</p>
                      <p className="font-mono-code mt-0.5 text-[10px] text-[#57534E]">
                        {eventMatch
                          ? new Date(eventMatch.occurred_at).toLocaleTimeString()
                          : "Pending"}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {order.cancellable && (
              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleCancel()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]/60 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  {cancelling ? "Cancelling..." : "Cancel Eligible Order"}
                </button>
              </div>
            )}
          </div>

          {/* Ordered Items & Event Log */}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="editorial-card rounded-2xl p-5">
              <h2 className="font-display text-lg font-bold text-[#1C1917]">Ordered Items</h2>
              <ul className="mt-3 divide-y divide-[#E5DDD0] text-sm">
                {order.items.map((it) => (
                  <li key={it.dish_id} className="flex justify-between py-2">
                    <span>
                      <span className="font-mono-code mr-1.5 text-xs font-semibold text-[#E85D04]">
                        {it.quantity}×
                      </span>
                      {it.name}
                    </span>
                    <span className="font-mono-code font-semibold">₹{it.line_total_rupees}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex justify-between border-t border-[#E5DDD0] pt-2.5 text-sm font-bold text-[#1C1917]">
                <span>Total Payable</span>
                <span className="font-mono-code">₹{order.total_rupees}</span>
              </div>
            </div>

            <div className="editorial-card rounded-2xl p-5">
              <h2 className="font-display text-lg font-bold text-[#1C1917]">Status Timeline Log</h2>
              <ul className="mt-3 space-y-2.5 text-xs">
                {(order.timeline ?? []).map((ev, i) => (
                  <li key={i} className="rounded-xl bg-[#FAF7F2] p-2.5">
                    <div className="flex items-center justify-between font-semibold text-[#1C1917]">
                      <span>{ev.status}</span>
                      <span className="font-mono-code text-[11px] text-[#57534E]">
                        {new Date(ev.occurred_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#57534E]">{ev.note}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function OrderTrackingPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <RequireAuthGuard>
        <OrderTrackingInner />
      </RequireAuthGuard>
    </div>
  );
}
