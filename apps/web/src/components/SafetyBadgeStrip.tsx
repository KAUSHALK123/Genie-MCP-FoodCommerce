"use client";

import { AlertTriangle, Leaf, MapPin, ShieldCheck, Wallet } from "lucide-react";
import type { AuthSessionState } from "@/lib/types";

export function SafetyBadgeStrip({
  session,
  compact = false,
}: {
  session: AuthSessionState;
  compact?: boolean;
}) {
  const city =
    session.addresses.find((a) => a.isDefault)?.city ?? session.addresses[0]?.city ?? "Bengaluru";
  const budget =
    session.profile.defaultBudgetPaise != null
      ? Math.round(session.profile.defaultBudgetPaise / 100)
      : (session.profile.defaultBudgetRupees ?? null);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 rounded-full border border-[#E5DDD0] bg-[#FFFDF9] px-2.5 py-1 text-xs font-medium text-[#1C1917]">
        <MapPin className="h-3.5 w-3.5 text-[#E85D04]" aria-hidden="true" />
        {city}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-1 text-xs font-medium text-[#15803D]">
        <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="capitalize">{session.profile.diet}</span>
      </span>
      {session.profile.allergens.length > 0 ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#FECACA] bg-[#FEE2E2] px-2.5 py-1 text-xs font-medium text-[#DC2626]">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          No {session.profile.allergens.join(", ")}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#E5DDD0] bg-[#FFFDF9] px-2.5 py-1 text-xs text-[#57534E]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
          No declared allergens
        </span>
      )}
      {!compact && budget != null && (
        <span className="font-mono-code inline-flex items-center gap-1 rounded-full border border-[#E5DDD0] bg-[#FFFDF9] px-2.5 py-1 text-xs font-medium text-[#1C1917]">
          <Wallet className="h-3.5 w-3.5 text-[#E85D04]" aria-hidden="true" />
          Budget ₹{budget}
        </span>
      )}
    </div>
  );
}
