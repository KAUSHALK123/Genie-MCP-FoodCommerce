"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, MapPin, ShieldCheck, XCircle } from "lucide-react";
import type { OrderPreviewPayload } from "@/lib/types";

export function OrderPreviewCard({
  preview,
  highValueStagePending = false,
  submitting = false,
  errorMsg = null,
  onApprove,
  onReject,
  onEditCart,
}: {
  preview: OrderPreviewPayload;
  highValueStagePending?: boolean;
  submitting?: boolean;
  errorMsg?: string | null;
  onApprove: (highValueConfirmed: boolean) => void;
  onReject?: () => void;
  onEditCart?: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.floor((new Date(preview.expires_at).getTime() - Date.now()) / 1000)),
  );

  useEffect(() => {
    const update = () => {
      setSecondsLeft(
        Math.max(0, Math.floor((new Date(preview.expires_at).getTime() - Date.now()) / 1000)),
      );
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [preview.expires_at]);

  const expired = secondsLeft <= 0;
  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="glass-panel rounded-2xl p-4 sm:p-5 border-[#E85D04]/30">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E5DDD0] pb-3">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1E6] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#C94A02]">
            Order Preview · Explicit Approval Required
          </span>
          <h4 className="mt-1.5 font-display text-lg font-bold text-[#1C1917]">
            {preview.summary.restaurant_name}
          </h4>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-[#57534E]">
            <MapPin className="h-3.5 w-3.5 text-[#E85D04]" aria-hidden="true" />
            {preview.summary.delivery_address.label} —{" "}
            {preview.summary.delivery_address.address_line}
          </p>
        </div>

        <div className="text-right">
          <div
            className={`font-mono-code inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
              expired ? "bg-[#FEE2E2] text-[#DC2626]" : "bg-[#F3EDE3] text-[#1C1917]"
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {expired ? "Expired" : `${mins}:${secs}`}
          </div>
          <p className="mt-1 text-xs text-[#57534E]">
            ETA ~{preview.summary.estimated_eta_minutes} min
          </p>
        </div>
      </div>

      {/* Items */}
      <ul className="my-3 divide-y divide-[#E5DDD0]/60 text-sm">
        {preview.summary.items.map((item) => (
          <li key={item.dish_id} className="flex items-center justify-between py-2">
            <span>
              <span className="font-mono-code mr-1.5 text-xs font-semibold text-[#E85D04]">
                {item.quantity}×
              </span>
              <span className="font-medium text-[#1C1917]">{item.name}</span>
            </span>
            <span className="font-mono-code font-medium text-[#1C1917]">
              ₹{item.line_total_rupees}
            </span>
          </li>
        ))}
      </ul>

      {/* Price Breakdown */}
      <div className="space-y-1 rounded-xl bg-[#F3EDE3]/70 p-3 text-xs text-[#57534E]">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="font-mono-code text-[#1C1917]">₹{preview.summary.subtotal_rupees}</span>
        </div>
        <div className="flex justify-between">
          <span>Delivery Fee</span>
          <span className="font-mono-code text-[#1C1917]">
            {preview.summary.delivery_fee_rupees === 0
              ? "₹0 (Free)"
              : `₹${preview.summary.delivery_fee_rupees}`}
          </span>
        </div>
        <div className="flex justify-between border-t border-[#E5DDD0] pt-1.5 text-sm font-bold text-[#1C1917]">
          <span>Final Payable (Simulated)</span>
          <span className="font-mono-code">₹{preview.summary.total_rupees}</span>
        </div>
      </div>

      {/* Deterministic Safety Badges */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {preview.safety_checks_passed.restaurant_open && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-medium text-[#15803D]">
            <ShieldCheck className="h-3 w-3" /> Open Restaurant
          </span>
        )}
        {preview.safety_checks_passed.diet_ok && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-medium text-[#15803D]">
            <ShieldCheck className="h-3 w-3" /> Diet Safe
          </span>
        )}
        {preview.safety_checks_passed.allergens_ok && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-medium text-[#15803D]">
            <ShieldCheck className="h-3 w-3" /> Declared Allergens Clear
          </span>
        )}
        {preview.safety_checks_passed.budget_ok && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-medium text-[#15803D]">
            <ShieldCheck className="h-3 w-3" /> Within Budget
          </span>
        )}
      </div>

      {/* High-Value > ₹2,000 Warning & Two-Stage Prompt */}
      {preview.requires_high_value_confirmation && (
        <div
          className={`mt-3 rounded-xl border p-3 text-xs ${
            highValueStagePending
              ? "border-[#D97706] bg-[#FEF3C7] text-[#92400E]"
              : "border-[#FCD34D] bg-[#FEF3C7]/70 text-[#92400E]"
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                {highValueStagePending
                  ? `Second Confirmation Required (Total ₹${preview.summary.total_rupees} > ₹${preview.high_value_threshold_rupees})`
                  : `High-Value Order Notice (> ₹${preview.high_value_threshold_rupees})`}
              </p>
              <p className="mt-0.5">
                {highValueStagePending
                  ? "Your first approval was recorded. Please click Confirm High-Value Order below to authorize final placement."
                  : "Orders exceeding ₹2,000 require two distinct explicit confirmations before placement."}
              </p>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      {/* Actions */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={submitting || expired}
          onClick={() => onApprove(highValueStagePending)}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E85D04] px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 transition hover:bg-[#C94A02] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {submitting
            ? "Processing..."
            : highValueStagePending
              ? `Confirm High-Value Order (₹${preview.summary.total_rupees})`
              : `Confirm Order (₹${preview.summary.total_rupees})`}
        </button>

        {onReject && (
          <button
            type="button"
            disabled={submitting}
            onClick={onReject}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FFFDF9] px-3.5 py-2.5 text-sm font-medium text-[#DC2626] hover:bg-[#FEE2E2]/50 disabled:opacity-50"
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
            Reject
          </button>
        )}

        {onEditCart && (
          <button
            type="button"
            disabled={submitting}
            onClick={onEditCart}
            className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3.5 py-2.5 text-sm font-medium text-[#57534E] hover:bg-[#F3EDE3]"
          >
            Edit Cart
          </button>
        )}
      </div>
    </div>
  );
}
