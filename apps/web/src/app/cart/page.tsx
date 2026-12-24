"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { LiveCartPanel } from "@/components/LiveCartPanel";
import { OrderPreviewCard } from "@/components/OrderPreviewCard";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";
import { useCart } from "@/contexts/CartContext";
import { apiFetch } from "@/lib/api";
import type { OrderPreviewPayload, OrderRecordView } from "@/lib/types";

function CartPageInner() {
  const router = useRouter();
  const { refreshCart } = useCart();

  const [preview, setPreview] = useState<OrderPreviewPayload | null>(null);
  const [highValueStagePending, setHighValueStagePending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handlePreview = async () => {
    setBusy(true);
    setErrorMsg(null);
    setHighValueStagePending(false);
    try {
      const data = await apiFetch<OrderPreviewPayload>("/orders/preview", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setPreview(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not generate order preview.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async (highValueConfirmed: boolean) => {
    if (!preview || busy) return;
    if (preview.requires_high_value_confirmation && !highValueStagePending) {
      // First explicit stage on > ₹2,000 asks for distinct second confirmation click
      setHighValueStagePending(true);
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ order: OrderRecordView }>("/orders", {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: preview.confirmation_id,
          high_value_confirmed: highValueConfirmed,
        }),
      });
      await refreshCart();
      const orderId = res.order.order_id ?? res.order.id;
      router.push(`/orders/${orderId}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Order placement failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#1C1917]">Your Cart & Checkout</h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Authoritative prices, budget ceiling, and declared safety checks verified server-side.
          </p>
        </div>
        <Link
          href="/chat"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-[#E85D04] hover:bg-[#FFF1E6]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Edit via Genie Chat
        </Link>
      </div>

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs font-medium text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="editorial-card rounded-3xl lg:col-span-6">
          <LiveCartPanel
            onPreviewRequested={() => void handlePreview()}
            onCartMutated={() => {
              setPreview(null);
              setHighValueStagePending(false);
            }}
          />
        </div>

        <div className="lg:col-span-6">
          {preview ? (
            <OrderPreviewCard
              preview={preview}
              highValueStagePending={highValueStagePending}
              submitting={busy}
              errorMsg={errorMsg}
              onApprove={(hv) => void handleConfirm(hv)}
              onReject={() => {
                setPreview(null);
                setHighValueStagePending(false);
              }}
            />
          ) : (
            <div className="editorial-card flex h-full min-h-[260px] flex-col items-center justify-center rounded-3xl p-8 text-center">
              <p className="font-display text-xl font-bold text-[#1C1917]">
                Order Preview Appears Here
              </p>
              <p className="mt-2 max-w-sm text-xs leading-relaxed text-[#57534E]">
                Click <strong>Preview Order & Confirm</strong> in your cart to validate restaurant
                hours, diet, allergens, budget, and mint a single-use confirmation token before
                placing.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CartPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <RequireAuthGuard>
        <CartPageInner />
      </RequireAuthGuard>
    </div>
  );
}
