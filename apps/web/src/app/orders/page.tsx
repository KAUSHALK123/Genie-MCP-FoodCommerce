"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Package, RotateCcw, Sparkles, XCircle } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";
import { useCart } from "@/contexts/CartContext";
import { apiFetch } from "@/lib/api";

interface OrderListItem {
  order_id: string;
  status: string;
  restaurant_id: string;
  restaurant_name: string;
  total_rupees: number;
  estimated_eta_minutes: number;
  placed_at: string;
  cancellable: boolean;
  item_count: number;
}

interface OrderDetailForReorder {
  order: {
    items: Array<{ dish_id: string; quantity: number }>;
  };
}

function OrdersInner() {
  const router = useRouter();
  const { addItem } = useCart();
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ orders: OrderListItem[] }>("/orders?limit=30");
      setOrders(res.orders);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load orders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleCancel = async (orderId: string) => {
    setBusyId(orderId);
    setErrorMsg(null);
    try {
      await apiFetch(`/orders/${orderId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Cancelled by customer in Orders page" }),
      });
      await loadOrders();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not cancel order.");
    } finally {
      setBusyId(null);
    }
  };

  const handleReorder = async (orderId: string) => {
    setBusyId(orderId);
    setErrorMsg(null);
    try {
      const detail = await apiFetch<OrderDetailForReorder>(`/orders/${orderId}`);
      for (let i = 0; i < detail.order.items.length; i++) {
        const it = detail.order.items[i]!;
        await addItem(it.dish_id, it.quantity, i === 0);
      }
      router.push("/cart");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Reorder blocked by current safety rules: ${err.message}`
          : "Could not reorder items.",
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#1C1917]">Order History</h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Live persisted order lifecycle (simulated kitchen & courier transitions).
          </p>
        </div>
        <Link
          href="/chat"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C94A02]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          New Order with Genie
        </Link>
      </div>

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="mt-6 space-y-3 animate-pulse">
          <div className="h-28 rounded-2xl bg-[#E5DDD0]/60" />
          <div className="h-28 rounded-2xl bg-[#E5DDD0]/40" />
        </div>
      ) : orders.length === 0 ? (
        <div className="editorial-card mt-8 rounded-3xl p-10 text-center">
          <Package className="mx-auto h-9 w-9 text-[#57534E]/60" />
          <h2 className="mt-3 font-display text-xl font-bold text-[#1C1917]">No orders yet</h2>
          <p className="mt-1 text-sm text-[#57534E]">
            Start a conversation with Genie or browse restaurants to place your first simulated
            order.
          </p>
          <Link
            href="/chat"
            className="mt-4 inline-block rounded-xl bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white"
          >
            Open Genie Chat
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {orders.map((ord) => (
            <div
              key={ord.order_id}
              className="editorial-card flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-code rounded-md bg-[#F3EDE3] px-2 py-0.5 text-xs font-bold text-[#1C1917]">
                    {ord.order_id}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      ord.status === "DELIVERED"
                        ? "bg-[#DCFCE7] text-[#15803D]"
                        : ord.status === "CANCELLED"
                          ? "bg-[#FEE2E2] text-[#DC2626]"
                          : "bg-[#FEF3C7] text-[#B45309]"
                    }`}
                  >
                    {ord.status}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-lg font-bold text-[#1C1917]">
                  {ord.restaurant_name}
                </h3>
                <p className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-[#57534E]">
                  <span>{ord.item_count} items</span>
                  <span className="font-mono-code font-semibold text-[#1C1917]">
                    ₹{ord.total_rupees}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#E85D04]" />
                    ETA {ord.estimated_eta_minutes}m
                  </span>
                  <span>{new Date(ord.placed_at).toLocaleString()}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/orders/${ord.order_id}`}
                  className="rounded-xl bg-[#E85D04] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C94A02]"
                >
                  Track Live
                </Link>
                <button
                  type="button"
                  disabled={busyId === ord.order_id}
                  onClick={() => void handleReorder(ord.order_id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F3EDE3]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reorder
                </button>
                <Link
                  href={`/chat?prompt=${encodeURIComponent(`Check the status of my order ${ord.order_id}`)}`}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#E85D04] hover:bg-[#FFF1E6]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Ask Genie
                </Link>
                {ord.cancellable && (
                  <button
                    type="button"
                    disabled={busyId === ord.order_id}
                    onClick={() => void handleCancel(ord.order_id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#FECACA] bg-[#FFFDF9] px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEE2E2]/60"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <RequireAuthGuard>
        <OrdersInner />
      </RequireAuthGuard>
    </div>
  );
}
