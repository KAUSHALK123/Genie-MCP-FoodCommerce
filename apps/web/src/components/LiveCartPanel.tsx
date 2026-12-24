"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Clock, Minus, Plus, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import { useCart } from "@/contexts/CartContext";

export function LiveCartPanel({
  onPreviewRequested,
  onCartMutated,
}: {
  onPreviewRequested?: () => void;
  onCartMutated?: () => void;
}) {
  const { cart, loading, updateItemQty, removeItem, clearCart } = useCart();
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const items = cart?.items ?? [];
  const subtotal = cart?.subtotalRupees ?? cart?.subtotal_rupees ?? 0;
  const deliveryFee = cart?.deliveryFeeRupees ?? cart?.delivery_fee_rupees ?? 0;
  const total = cart?.totalRupees ?? cart?.total_rupees ?? 0;
  const eta = cart?.estimatedEtaMinutes ?? cart?.estimated_eta_minutes ?? null;
  const effectiveBudget = cart?.effectiveBudgetRupees ?? cart?.effective_budget_rupees ?? null;
  const remainingBudget = effectiveBudget != null ? effectiveBudget - total : null;
  const withinBudget = cart?.withinBudget ?? cart?.within_budget ?? true;
  const validation = cart?.validation;

  const handleQty = async (dishId: string, nextQty: number) => {
    setBusyItemId(dishId);
    setActionError(null);
    try {
      if (nextQty <= 0) {
        await removeItem(dishId);
      } else {
        await updateItemQty(dishId, nextQty);
      }
      onCartMutated?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update cart item.");
    } finally {
      setBusyItemId(null);
    }
  };

  const handleClear = async () => {
    setBusyItemId("__all__");
    setActionError(null);
    try {
      await clearCart();
      onCartMutated?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not clear cart.");
    } finally {
      setBusyItemId(null);
    }
  };

  return (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center justify-between border-b border-[#E5DDD0] pb-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-[#E85D04]" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-[#1C1917]">Live Cart</h3>
          </div>
          {items.length > 0 && (
            <button
              type="button"
              disabled={busyItemId === "__all__"}
              onClick={handleClear}
              className="text-xs font-medium text-[#57534E] hover:text-[#DC2626]"
            >
              Clear
            </button>
          )}
        </div>

        {loading && !cart ? (
          <div className="mt-4 space-y-2 animate-pulse">
            <div className="h-12 rounded-xl bg-[#E5DDD0]/60" />
            <div className="h-12 rounded-xl bg-[#E5DDD0]/40" />
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#E5DDD0] bg-[#FAF7F2] p-6 text-center">
            <ShoppingBag className="mx-auto h-7 w-7 text-[#57534E]/60" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[#1C1917]">Your cart is empty</p>
            <p className="mt-1 text-xs text-[#57534E]">
              Ask Genie to find dishes or browse restaurants to add items.
            </p>
            <Link
              href="/restaurants"
              className="mt-3 inline-block rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3 py-1.5 text-xs font-semibold text-[#E85D04] hover:bg-[#FFF1E6]"
            >
              Explore Restaurants
            </Link>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {cart?.restaurant && (
              <div className="flex items-center justify-between rounded-xl bg-[#F3EDE3]/80 px-3 py-2 text-xs">
                <span className="font-semibold text-[#1C1917]">{cart.restaurant.name}</span>
                <span
                  className={`font-medium ${
                    (cart.restaurant.isOpen ?? cart.restaurant.is_open ?? true)
                      ? "text-[#15803D]"
                      : "text-[#DC2626]"
                  }`}
                >
                  {(cart.restaurant.isOpen ?? cart.restaurant.is_open ?? true) ? "Open" : "Closed"}
                </span>
              </div>
            )}

            {actionError && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-xs text-[#991B1B]">
                {actionError}
              </div>
            )}

            {validation && !validation.valid && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-xs text-[#991B1B]">
                <p className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" /> Safety validation issue
                </p>
                {validation.issues.map((iss, idx) => (
                  <p key={idx} className="mt-0.5">
                    {iss.message}
                  </p>
                ))}
              </div>
            )}

            <ul className="space-y-2.5">
              {items.map((item) => {
                const dishId = item.dishId ?? item.dish_id ?? "";
                const unitPrice = item.unitPriceRupees ?? item.unit_price_rupees ?? 0;
                const lineTotal =
                  item.lineTotalRupees ?? item.line_total_rupees ?? unitPrice * item.quantity;
                const isBusy = busyItemId === dishId;

                return (
                  <li
                    key={dishId}
                    className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#1C1917]">{item.name}</p>
                        <p className="font-mono-code mt-0.5 text-[11px] text-[#57534E]">
                          ₹{unitPrice} each
                        </p>
                      </div>
                      <span className="font-mono-code font-bold text-[#1C1917]">₹{lineTotal}</span>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-0.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQty(dishId, item.quantity - 1)}
                          className="rounded-md p-1 text-[#1C1917] hover:bg-[#F3EDE3] disabled:opacity-40"
                          aria-label={`Decrease quantity of ${item.name}`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="font-mono-code min-w-[20px] text-center font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQty(dishId, item.quantity + 1)}
                          className="rounded-md p-1 text-[#1C1917] hover:bg-[#F3EDE3] disabled:opacity-40"
                          aria-label={`Increase quantity of ${item.name}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQty(dishId, 0)}
                        className="rounded-lg p-1.5 text-[#57534E] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* Budget Meter & Totals */}
      {items.length > 0 && (
        <div className="mt-4 space-y-3 border-t border-[#E5DDD0] pt-3">
          {effectiveBudget != null && (
            <div className="rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] p-3 text-xs">
              <div className="flex justify-between font-medium">
                <span className="text-[#57534E]">Budget Ceiling</span>
                <span className="font-mono-code text-[#1C1917]">₹{effectiveBudget}</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E5DDD0]">
                <div
                  className={`h-full transition-all ${
                    !withinBudget
                      ? "bg-[#DC2626]"
                      : total / effectiveBudget > 0.85
                        ? "bg-[#D97706]"
                        : "bg-[#15803D]"
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round((total / Math.max(1, effectiveBudget)) * 100))}%`,
                  }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px]">
                <span className="text-[#57534E]">Current: ₹{total}</span>
                <span
                  className={`font-mono-code font-semibold ${
                    (remainingBudget ?? 0) < 0 ? "text-[#DC2626]" : "text-[#15803D]"
                  }`}
                >
                  {(remainingBudget ?? 0) < 0
                    ? `Over by ₹${Math.abs(remainingBudget ?? 0)}`
                    : `Remaining: ₹${remainingBudget}`}
                </span>
              </div>
            </div>
          )}

          <div className="space-y-1 text-xs text-[#57534E]">
            <div className="flex justify-between">
              <span>Food Subtotal</span>
              <span className="font-mono-code text-[#1C1917]">₹{subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery Fee</span>
              <span className="font-mono-code text-[#1C1917]">₹{deliveryFee}</span>
            </div>
            {eta != null && (
              <div className="flex justify-between">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-[#E85D04]" /> Estimated Delivery
                </span>
                <span className="font-mono-code font-medium text-[#1C1917]">{eta} min</span>
              </div>
            )}
            <div className="flex justify-between border-t border-[#E5DDD0] pt-1.5 text-sm font-bold text-[#1C1917]">
              <span>Final Payable</span>
              <span className="font-mono-code">₹{total}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg bg-[#DCFCE7]/60 px-2.5 py-1.5 text-[11px] font-medium text-[#15803D]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Declared ingredients & diet verified</span>
          </div>

          {onPreviewRequested ? (
            <button
              type="button"
              onClick={onPreviewRequested}
              className="w-full rounded-xl bg-[#E85D04] py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 transition hover:bg-[#C94A02]"
            >
              Preview Order & Confirm
            </button>
          ) : (
            <Link
              href="/cart"
              className="block w-full rounded-xl bg-[#E85D04] py-2.5 text-center text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 transition hover:bg-[#C94A02]"
            >
              Review Cart & Checkout
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
