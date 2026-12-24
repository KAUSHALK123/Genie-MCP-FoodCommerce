"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, MapPin, ShieldAlert } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { apiFetch } from "@/lib/api";
import { COMMON_ALLERGENS, DIET_OPTIONS } from "@/lib/cuisineMedia";
import type { DietType } from "@/lib/types";

function ProfilePageInner() {
  const { session, refreshAuth } = useAuth();
  const { refreshCart } = useCart();

  const [name, setName] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("");
  const [maxSpice, setMaxSpice] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [cartWarning, setCartWarning] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setName(session.user.name);
    setDiet(session.profile.diet);
    setAllergens(session.profile.allergens);
    const b =
      session.profile.defaultBudgetPaise != null
        ? Math.round(session.profile.defaultBudgetPaise / 100)
        : "";
    setBudget(String(b));
    setMaxSpice(
      session.profile.preferredSpiceMax != null ? String(session.profile.preferredSpiceMax) : "",
    );
  }, [session]);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setCartWarning(null);
    setErrorMsg(null);

    try {
      const budgetNum = budget.trim() ? Number(budget) : null;
      const spiceNum = maxSpice.trim() ? Number(maxSpice) : null;

      const res = await apiFetch<{
        cartValidation?: { valid: boolean; issues: Array<{ message: string }> };
      }>("/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          diet,
          allergens,
          defaultBudgetRupees:
            budgetNum !== null && Number.isFinite(budgetNum) && budgetNum > 0
              ? Math.round(budgetNum)
              : null,
          preferredSpiceMax:
            spiceNum !== null && Number.isFinite(spiceNum) ? Math.round(spiceNum) : null,
        }),
      });

      await refreshAuth();
      await refreshCart();

      setSavedMsg("Profile preferences saved to PostgreSQL.");
      if (res.cartValidation && !res.cartValidation.valid) {
        setCartWarning(res.cartValidation.issues.map((i) => i.message).join(" "));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#1C1917]">
            Profile & Dietary Safety
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Changes immediately revalidate any active cart and constrain future Genie conversations.
          </p>
        </div>
        <Link
          href="/addresses"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-4 py-2 text-sm font-semibold text-[#1C1917] hover:bg-[#F3EDE3]"
        >
          <MapPin className="h-4 w-4 text-[#E85D04]" />
          Manage Addresses
        </Link>
      </div>

      {savedMsg && (
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] px-4 py-3 text-sm font-medium text-[#15803D]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {savedMsg}
        </div>
      )}

      {cartWarning && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs text-[#991B1B]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Your active cart contains incompatible items:</p>
            <p className="mt-0.5">{cartWarning}</p>
            <Link href="/cart" className="mt-1 inline-block font-semibold underline">
              Review Cart
            </Link>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSave} className="editorial-card mt-6 space-y-6 rounded-3xl p-6 sm:p-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold text-[#1C1917]">
              Name
            </label>
            <input
              id="prof-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-email" className="block text-xs font-semibold text-[#1C1917]">
              Account Email
            </label>
            <input
              id="prof-email"
              disabled
              value={session?.user.email ?? ""}
              className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#F3EDE3]/60 px-3 py-2.5 text-sm text-[#57534E]"
            />
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-[#1C1917]">Dietary Preference</p>
          <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
            {DIET_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDiet(opt.value as DietType)}
                className={`rounded-xl border p-3.5 text-left transition ${
                  diet === opt.value
                    ? "border-[#E85D04] bg-[#FFF1E6]"
                    : "border-[#E5DDD0] bg-[#FFFDF9] hover:bg-[#F3EDE3]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#1C1917]">{opt.label}</span>
                  {diet === opt.value && <CheckCircle2 className="h-4 w-4 text-[#E85D04]" />}
                </div>
                <p className="mt-0.5 text-xs text-[#57534E]">{opt.desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-[#1C1917]">Declared Allergens</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {COMMON_ALLERGENS.map((a) => {
              const active = allergens.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => toggleAllergen(a.id)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]"
                      : "border-[#E5DDD0] bg-[#FFFDF9] text-[#57534E] hover:bg-[#F3EDE3]"
                  }`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7]/70 p-3 text-xs text-[#92400E]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
            <span>
              <strong>Safety Scope Notice:</strong> Allergen checks validate declared dataset
              ingredients only and do not guarantee medical-grade absence of kitchen
              cross-contamination.
            </span>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="prof-budget" className="block text-xs font-semibold text-[#1C1917]">
              Default Budget (₹, blank for none)
            </label>
            <input
              id="prof-budget"
              type="number"
              min={50}
              max={100000}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="font-mono-code mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-spice" className="block text-xs font-semibold text-[#1C1917]">
              Preferred Max Spice Level (0–5, optional)
            </label>
            <input
              id="prof-spice"
              type="number"
              min={0}
              max={5}
              value={maxSpice}
              onChange={(e) => setMaxSpice(e.target.value)}
              className="font-mono-code mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#E85D04] px-6 py-3 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 transition hover:bg-[#C94A02] disabled:opacity-50"
        >
          {saving ? "Saving preferences..." : "Save Preferences"}
        </button>
      </form>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <RequireAuthGuard>
        <ProfilePageInner />
      </RequireAuthGuard>
    </div>
  );
}
