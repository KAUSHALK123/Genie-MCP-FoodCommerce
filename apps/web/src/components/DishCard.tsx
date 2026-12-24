"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  Flame,
  Leaf,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { ApiClientError } from "@/lib/api";
import { useCart } from "@/contexts/CartContext";
import type { RecommendationDish } from "@/lib/types";

export function DishCard({
  dish,
  restaurantId,
  restaurantName,
  restaurantIsOpen = true,
  onAskGenie,
  onAddedToCart,
}: {
  dish: RecommendationDish;
  restaurantId?: string;
  restaurantName?: string;
  restaurantIsOpen?: boolean;
  onAskGenie?: (prompt: string) => void;
  onAddedToCart?: () => void;
}) {
  const { addItem } = useCart();
  const [adding, setAdding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsReplaceConfirm, setNeedsReplaceConfirm] = useState(false);
  const [addedOk, setAddedOk] = useState(false);

  const priceRupees = dish.price_rupees ?? dish.priceRupees ?? 0;
  const vegType = dish.veg_type ?? dish.vegType ?? "veg";
  const jainFriendly = dish.jain_friendly ?? dish.jainFriendly ?? false;
  const spiceLevel = dish.spice_level ?? dish.spiceLevel ?? 0;
  const etaMin = dish.estimated_eta_minutes ?? dish.estimatedEtaMinutes ?? dish.eta_minutes;
  const isSafe = dish.is_safe_for_user ?? dish.isSafeForUser ?? true;
  const blocked = dish.blocked_reasons ?? dish.blockedReasons ?? [];
  const allergens = dish.allergens ?? [];

  const handleAdd = async (replace = false) => {
    setAdding(true);
    setErrorMsg(null);
    setNeedsReplaceConfirm(false);
    try {
      await addItem(dish.id, 1, replace);
      setAddedOk(true);
      onAddedToCart?.();
      setTimeout(() => setAddedOk(false), 1800);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "DIFFERENT_RESTAURANT_IN_CART") {
        setNeedsReplaceConfirm(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Could not add dish to cart.");
      }
    } finally {
      setAdding(false);
    }
  };

  return (
    <div
      className={`editorial-card flex flex-col justify-between rounded-2xl p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
        !isSafe || !restaurantIsOpen ? "opacity-85 bg-[#FAF7F2]" : ""
      }`}
    >
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold uppercase ${
                  vegType === "veg"
                    ? "bg-[#DCFCE7] text-[#15803D]"
                    : vegType === "egg"
                      ? "bg-[#FEF3C7] text-[#B45309]"
                      : "bg-[#FEE2E2] text-[#DC2626]"
                }`}
              >
                <Leaf className="h-3 w-3" aria-hidden="true" />
                {vegType}
              </span>
              {jainFriendly && (
                <span className="rounded-md bg-[#E0F2FE] px-1.5 py-0.5 text-[11px] font-semibold text-[#0369A1]">
                  Jain
                </span>
              )}
              <span className="font-mono-code text-[11px] text-[#57534E]">{dish.id}</span>
            </div>
            <h4 className="mt-1 font-semibold leading-snug text-[#1C1917]">{dish.name}</h4>
            {restaurantName && (
              <p className="text-xs text-[#57534E]">
                {restaurantName}
                {!restaurantIsOpen && (
                  <span className="ml-1.5 font-semibold text-[#DC2626]">(Closed)</span>
                )}
              </p>
            )}
          </div>
          <div className="text-right shrink-0">
            <p className="font-mono-code text-base font-bold text-[#1C1917]">₹{priceRupees}</p>
            {typeof dish.rating === "number" && (
              <p className="mt-0.5 inline-flex items-center gap-0.5 text-xs font-medium text-[#57534E]">
                <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                {dish.rating.toFixed(1)}
              </p>
            )}
          </div>
        </div>

        {/* Metadata strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#57534E]">
          {etaMin != null && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#F3EDE3] px-2 py-0.5 font-medium text-[#1C1917]">
              <Clock className="h-3 w-3 text-[#E85D04]" aria-hidden="true" />
              {etaMin} min
            </span>
          )}
          <span
            className="inline-flex items-center gap-0.5 rounded-lg bg-[#F3EDE3] px-2 py-0.5"
            title={`Spice level ${spiceLevel} out of 5`}
          >
            <Flame
              className={`h-3 w-3 ${spiceLevel >= 3 ? "text-[#E85D04]" : "text-[#57534E]"}`}
              aria-hidden="true"
            />
            Spice {spiceLevel}/5
          </span>
          {allergens.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#FEF3C7]/80 px-2 py-0.5 text-[11px] font-medium text-[#92400E]">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Contains: {allergens.join(", ")}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#DCFCE7]/60 px-2 py-0.5 text-[11px] font-medium text-[#15803D]">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              No declared allergens
            </span>
          )}
        </div>

        {!isSafe && blocked.length > 0 && (
          <div className="flex items-start gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEE2E2]/80 px-2.5 py-2 text-xs text-[#991B1B]">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{blocked.map((b) => b.message).join(" ")}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-2.5 py-2 text-xs text-[#991B1B]">
            {errorMsg}
          </div>
        )}

        {needsReplaceConfirm && (
          <div className="rounded-xl border border-[#FCD34D] bg-[#FEF3C7] p-2.5 text-xs text-[#92400E]">
            <p className="font-medium">Your cart has items from another restaurant.</p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => void handleAdd(true)}
                className="rounded-lg bg-[#E85D04] px-2.5 py-1 font-semibold text-white"
              >
                Replace Cart
              </button>
              <button
                type="button"
                onClick={() => setNeedsReplaceConfirm(false)}
                className="rounded-lg border border-[#D97706]/30 bg-white px-2.5 py-1 font-medium text-[#1C1917]"
              >
                Keep Current
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Card Actions */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E5DDD0]/70 pt-3">
        <button
          type="button"
          disabled={adding || !isSafe || !restaurantIsOpen}
          onClick={() => void handleAdd(false)}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            !isSafe || !restaurantIsOpen
              ? "cursor-not-allowed bg-[#E5DDD0] text-[#57534E]"
              : addedOk
                ? "bg-[#15803D] text-white"
                : "bg-[#E85D04] text-white hover:bg-[#C94A02]"
          }`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {adding
            ? "Adding..."
            : addedOk
              ? "Added ✓"
              : !restaurantIsOpen
                ? "Closed"
                : "Add to Cart"}
        </button>

        {restaurantId && (
          <Link
            href={`/restaurants/${restaurantId}`}
            className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-2.5 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F3EDE3]"
          >
            Menu
          </Link>
        )}

        {onAskGenie && (
          <button
            type="button"
            onClick={() =>
              onAskGenie(
                `Tell me about ${dish.name} (${dish.id}) or suggest something similar that fits my profile.`,
              )
            }
            className="inline-flex items-center gap-1 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-2.5 py-2 text-xs font-medium text-[#E85D04] hover:bg-[#FFF1E6]"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Ask
          </button>
        )}
      </div>
    </div>
  );
}
